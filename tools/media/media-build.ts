// Build-time media pipeline for pequeverso.com.
//
// Reads tools/media/sources.json (declarative list of external sources), derives responsive WebP/AVIF
// images, H.264 clips with posters, the Open Graph card and the favicon set, and writes
// media/manifest.json (provenance, rights, export parameters, output hashes).
//
// Usage (from the repo root or from tools/media):
//   node tools/media/media-build.ts                 build everything that is missing (idempotent)
//   node tools/media/media-build.ts --only gf.page  build only ids equal to / starting with the value
//   node tools/media/media-build.ts --force         re-encode even when the output already exists
//   node tools/media/media-build.ts --check         verify media/manifest.json against disk (no sources needed)
//   node tools/media/media-build.ts --no-prune      keep files under public/media that the manifest does not list
//
// Originals never enter the repository: outputs are named <id-slug>-w<width>-<hash8>.<ext> where hash8
// derives from the source sha256 plus the export parameters, so a changed source or a changed quality
// produces a new file name (and the old one is pruned). Videos: <id-slug>-crf<crf>-<hash8>.mp4 and,
// when enabled, <id-slug>-vp9-crf<crf>-<hash8>.webm.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ffmpegPath from "ffmpeg-static";
import ffprobeStatic from "ffprobe-static";
import sharp, { type Sharp } from "sharp";

// --- Shapes of tools/media/sources.json and media/manifest.json -----------------------------
type Rgb = { r: number; g: number; b: number };
type RoleSpec = {
  widths: number[];
  quality: number;
  avif?: number[];
  avifQuality?: number;
  sharpen?: boolean;
  alphaQuality?: number;
};
type OgCompose = {
  kind: "og-card";
  width: number;
  height: number;
  background: string;
  band: string;
  bandHeight: number;
  logoWidth: number;
  basename: string;
};
type FaviconCompose = {
  kind: "favicons";
  background: string;
  mark?: "isolated" | "disc";
  inset?: number;
  appleInset?: number;
};
type VideoOptions = { maxSeconds: number; posterAt: number; posterWidths: number[]; webm: boolean };
type SourceRef = { library: string; path: string };
type SourceItem = {
  id: string;
  role: string;
  page: string;
  group: string;
  source: SourceRef;
  provenance: string | Record<string, unknown>;
  alt: Record<string, string>;
  outputs?: Partial<RoleSpec>;
  compose?: OgCompose | FaviconCompose;
  text?: unknown;
  rights?: Record<string, unknown>;
  video?: Partial<VideoOptions>;
};
type Sources = {
  libraries: Record<string, { env: string; default: string }>;
  roles: Record<string, RoleSpec | undefined>;
  rights: Record<string, unknown> & { basis?: unknown };
  provenanceProfiles: Record<string, Record<string, unknown> | undefined>;
  items: SourceItem[];
};
type OutputRecord = {
  file: string;
  bytes: number;
  sha256: string;
  width?: number | undefined;
  height?: number | undefined;
  format: string;
  quality: number | string | null;
};
type VideoEncode = {
  codec: string;
  profile: string;
  pixelFormat: string;
  shortSide: number;
  fps: number;
  crf: number;
  maxrate: string;
  bufsize: string;
  gop: number;
  audio: string;
  maxSeconds: number;
};
type ManifestItem = {
  id: string;
  role: string;
  page: string;
  kind: "image" | "video";
  source: SourceRef & {
    sha256: string;
    bytes: number;
    width?: number | undefined;
    height?: number | undefined;
  };
  provenance: Record<string, unknown>;
  rights: Record<string, unknown>;
  alt: Record<string, string>;
  text?: unknown;
  outputs: OutputRecord[];
  video?: Record<string, unknown>;
};
type Manifest = { items: ManifestItem[] };
type Encoded = { file: string; crf: number };
type ImageEncodeSpec = RoleSpec & { width: number; format: "webp" | "avif" };

const PIPELINE_VERSION = 1;
const MAX_VIDEO_BYTES = 2_200_000;
const MAX_VIDEO_MB = "2.2 MB";
const AVIF_QUALITY = 55;
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_TOTAL_BYTES = 25 * 1024 * 1024;

const toolDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(toolDir, "..", "..");
const sourcesPath = join(toolDir, "sources.json");
const manifestPath = join(repoRoot, "media", "manifest.json");
const mediaDir = join(repoRoot, "public", "media");
const publicDir = join(repoRoot, "public");

const args = process.argv.slice(2);
const flag = (name: string): boolean => args.includes(name);
const option = (name: string): string | undefined => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const CHECK = flag("--check");
const FORCE = flag("--force");
const PRUNE = !flag("--no-prune");
const ONLY = option("--only");
const VERBOSE = flag("--verbose");

const toPosix = (p: string): string => p.split("\\").join("/");
const relRepo = (abs: string): string => toPosix(relative(repoRoot, abs));
const sha256 = (buf: string | Buffer): string => createHash("sha256").update(buf).digest("hex");
const sha256File = (file: string): string => sha256(readFileSync(file));
const slug = (id: string): string => id.replace(/[^a-z0-9]+/gi, "-").toLowerCase();
const mb = (bytes: number): string => `${(bytes / 1048576).toFixed(2)} MB`;
const log = (...m: unknown[]): void => console.log(...m);
const fail = (msg: string): never => {
  console.error(`media-build: ${msg}`);
  process.exit(1);
};

function walk(dir: string): string[] {
  const out: string[] = [];
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

function ensureDir(file: string): void {
  mkdirSync(dirname(file), { recursive: true });
}

function readJson<T>(file: string): T {
  return JSON.parse(readFileSync(file, "utf8")) as T;
}

function paramsHash(sourceSha: string, params: unknown): string {
  return sha256(`${sourceSha}|v${PIPELINE_VERSION}|${JSON.stringify(params)}`).slice(0, 8);
}

// ---------------------------------------------------------------------------
// --check: manifest vs disk, no external sources needed (runs in CI).
// ---------------------------------------------------------------------------
function outputProblems(id: string, out: OutputRecord, abs: string, size: number): string[] {
  const problems: string[] = [];
  if (size !== out.bytes)
    problems.push(`${id}: ${out.file} is ${size} bytes, manifest says ${out.bytes}`);
  if (sha256File(abs) !== out.sha256)
    problems.push(`${id}: ${out.file} sha256 differs from manifest`);
  if (size > MAX_FILE_BYTES) problems.push(`${id}: ${out.file} exceeds 5 MB`);
  return problems;
}

function checkOutput(
  item: ManifestItem,
  out: OutputRecord,
  declared: Map<string, string>,
  errors: string[],
): number {
  const abs = resolve(repoRoot, out.file);
  if (declared.has(out.file)) errors.push(`${item.id}: duplicate output ${out.file}`);
  declared.set(out.file, item.id);
  if (!existsSync(abs)) {
    errors.push(`${item.id}: missing ${out.file}`);
    return 0;
  }
  const stat = statSync(abs);
  errors.push(...outputProblems(item.id, out, abs, stat.size));
  return out.file.startsWith("public/media/") ? stat.size : 0;
}

function checkVideo(item: ManifestItem, errors: string[]): void {
  const mp4 = item.outputs.find((o) => o.format === "mp4");
  if (!mp4) errors.push(`${item.id}: video without mp4 output`);
  else if (mp4.bytes > MAX_VIDEO_BYTES) errors.push(`${item.id}: mp4 exceeds ${MAX_VIDEO_MB}`);
  if (!item.outputs.some((o) => o.format === "webp"))
    errors.push(`${item.id}: video without poster`);
}

function orphanProblems(declared: Map<string, string>): string[] {
  return walk(mediaDir)
    .map((file) => relRepo(file))
    .filter((rel) => !declared.has(rel))
    .map((rel) => `orphan file not in manifest: ${rel}`);
}

function checkManifest(): void {
  if (!existsSync(manifestPath)) fail("media/manifest.json is missing; run the build first");
  const manifest = readJson<Manifest>(manifestPath);
  const errors: string[] = [];
  const declared = new Map<string, string>();
  let total = 0;
  for (const item of manifest.items) {
    for (const out of item.outputs) total += checkOutput(item, out, declared, errors);
    if (item.kind === "video") checkVideo(item, errors);
  }
  errors.push(...orphanProblems(declared));
  if (total > MAX_TOTAL_BYTES)
    errors.push(`public/media total ${mb(total)} exceeds ${mb(MAX_TOTAL_BYTES)}`);
  log(
    `media-build --check: ${manifest.items.length} items, ${declared.size} outputs, public/media ${mb(total)}`,
  );
  if (errors.length) {
    for (const e of errors) console.error(`  x ${e}`);
    process.exit(1);
  }
  log("  ok: manifest matches disk");
}

if (CHECK) {
  checkManifest();
  process.exit(0);
}

// ---------------------------------------------------------------------------
// Build
// ---------------------------------------------------------------------------
const sources = readJson<Sources>(sourcesPath);
const ffprobePath = ffprobeStatic.path;
if (!ffmpegPath || !existsSync(ffmpegPath))
  fail("ffmpeg-static binary not found; run `npm install` inside tools/media");
const ffmpegBin: string = ffmpegPath ?? "";
if (!existsSync(ffprobePath))
  fail("ffprobe-static binary not found; run `npm install` inside tools/media");

const libraryRoots: Record<string, string | undefined> = Object.fromEntries(
  Object.entries(sources.libraries).map(([name, cfg]) => [
    name,
    toPosix(process.env[cfg.env] || cfg.default),
  ]),
);

function sourceAbs(source: SourceRef): string {
  const root = libraryRoots[source.library] ?? fail(`unknown library "${source.library}"`);
  const abs = resolve(root, source.path);
  if (!existsSync(abs))
    fail(`source not found: ${abs} (set ${sources.libraries[source.library]?.env})`);
  return abs;
}

function resolveProvenance(item: SourceItem): Record<string, unknown> {
  const base =
    typeof item.provenance === "string" ? sources.provenanceProfiles[item.provenance] : {};
  if (typeof item.provenance === "string" && !base)
    fail(`${item.id}: unknown provenance profile ${item.provenance}`);
  return { ...base, ...(typeof item.provenance === "object" ? item.provenance : {}) };
}

function resolveRights(item: SourceItem): Record<string, unknown> {
  const { basis: _basis, ...defaults } = sources.rights;
  return { ...defaults, ...(item.rights || {}) };
}

function selected(item: SourceItem): boolean {
  if (!ONLY) return true;
  return item.id === ONLY || item.id.startsWith(ONLY);
}

function run(bin: string, cmdArgs: string[]): Buffer {
  const res = spawnSync(bin, cmdArgs, { encoding: "buffer", maxBuffer: 256 * 1024 * 1024 });
  if (res.status !== 0) {
    throw new Error(`${bin} ${cmdArgs.join(" ")}\n${res.stderr?.toString() || ""}`);
  }
  return res.stdout;
}

function ffprobe(file: string): {
  codec: string | undefined;
  width: number | undefined;
  height: number | undefined;
  fps: number | null;
  duration: number;
} {
  const out = run(ffprobePath, [
    "-v",
    "error",
    "-select_streams",
    "v:0",
    "-show_entries",
    "stream=codec_name,width,height,r_frame_rate,duration:format=duration,size",
    "-of",
    "json",
    file,
  ]).toString();
  type Stream = {
    codec_name?: string;
    width?: number;
    height?: number;
    r_frame_rate?: string;
    duration?: string;
  };
  const json = JSON.parse(out) as { streams?: Stream[]; format?: { duration?: string } };
  const stream: Stream = json.streams?.[0] || {};
  const [num = 0, den = 0] = String(stream.r_frame_rate || "30/1")
    .split("/")
    .map(Number);
  return {
    codec: stream.codec_name,
    width: stream.width,
    height: stream.height,
    fps: den ? Math.round((num / den) * 100) / 100 : null,
    duration: Number(json.format?.duration ?? stream.duration ?? 0),
  };
}

async function outputRecord(
  abs: string,
  extra: Pick<OutputRecord, "width" | "height" | "format" | "quality">,
): Promise<OutputRecord> {
  const buf = readFileSync(abs);
  return { file: relRepo(abs), bytes: buf.length, sha256: sha256(buf), ...extra };
}

async function imageDims(abs: string): Promise<{ width: number; height: number }> {
  const meta = await sharp(abs).metadata();
  return { width: meta.width, height: meta.height };
}

function encoderFor(pipeline: Sharp, spec: ImageEncodeSpec): Sharp {
  const { format, quality, alphaQuality } = spec;
  if (format === "webp") {
    return pipeline.webp({
      quality,
      effort: 6,
      smartSubsample: true,
      alphaQuality: alphaQuality ?? 100,
    });
  }
  if (format === "avif") return pipeline.avif({ quality, effort: 6 });
  return fail(`unsupported image format ${format}`);
}

// Encodes one responsive width. Returns the manifest output record.
async function encodeImage(
  item: SourceItem,
  src: string,
  sourceSha: string,
  spec: ImageEncodeSpec,
): Promise<OutputRecord> {
  const { width, format, quality, sharpen, alphaQuality } = spec;
  const params = {
    width,
    format,
    quality,
    sharpen: Boolean(sharpen),
    alphaQuality: alphaQuality ?? null,
  };
  const hash = paramsHash(sourceSha, params);
  const file = join(mediaDir, item.group, `${slug(item.id)}-w${width}-${hash}.${format}`);
  if (!existsSync(file) || FORCE) {
    ensureDir(file);
    let pipeline = sharp(src).rotate().resize({ width, withoutEnlargement: true });
    if (sharpen) pipeline = pipeline.sharpen({ sigma: 0.5, m1: 0.5, m2: 1 });
    await encoderFor(pipeline, spec).toFile(file);
    if (VERBOSE) log(`  wrote ${relRepo(file)}`);
  }
  const dims = await imageDims(file);
  return outputRecord(file, { ...dims, format, quality });
}

// Role defaults (sources.json roles.<role>) merged with the item-level `outputs` override:
// `widths` (WebP), `avif` (AVIF widths, [] disables), `avifQuality`, `quality`, `sharpen`, `alphaQuality`.
function imageSpec(item: SourceItem): RoleSpec & { avif: number[]; avifQuality: number } {
  const role = sources.roles[item.role] ?? fail(`${item.id}: unknown role ${item.role}`);
  return { avif: [], avifQuality: AVIF_QUALITY, ...role, ...(item.outputs || {}) };
}

async function buildImage(
  item: SourceItem,
  src: string,
  sourceSha: string,
): Promise<OutputRecord[]> {
  const spec = imageSpec(item);
  // Never enlarge: widths above the source width collapse to the source width (deduplicated).
  const meta = await sharp(src).metadata();
  const effective = (widths: number[]): number[] =>
    [...new Set(widths.map((w) => Math.min(w, meta.width)))].sort((a, b) => a - b);
  const outputs: OutputRecord[] = [];
  for (const width of effective(spec.widths)) {
    outputs.push(await encodeImage(item, src, sourceSha, { ...spec, width, format: "webp" }));
  }
  const { alphaQuality: _alphaQuality, ...avif } = spec;
  for (const width of effective(spec.avif)) {
    outputs.push(
      await encodeImage(item, src, sourceSha, {
        ...avif,
        quality: spec.avifQuality,
        width,
        format: "avif",
      }),
    );
  }
  return outputs;
}

// 1200x630 Open Graph card: cream background, centered logo, navy band at the bottom.
// Fixed file names (src/views/metadata.ts references the PNG); cheap enough to re-render every run,
// and sharp's encoders are deterministic, so unchanged inputs produce byte-identical files.
async function buildOgCard(item: SourceItem, c: OgCompose, src: string): Promise<OutputRecord[]> {
  const png = join(mediaDir, item.group, `${c.basename}.png`);
  const webp = join(mediaDir, item.group, `${c.basename}.webp`);
  ensureDir(png);
  const logo = await sharp(src)
    .resize({ width: c.logoWidth, withoutEnlargement: true })
    .png()
    .toBuffer();
  const logoMeta = await sharp(logo).metadata();
  const area = c.height - c.bandHeight;
  const band = await sharp({
    create: { width: c.width, height: c.bandHeight, channels: 3, background: c.band },
  })
    .png()
    .toBuffer();
  const composed = await sharp({
    create: { width: c.width, height: c.height, channels: 3, background: c.background },
  })
    .composite([
      {
        input: logo,
        left: Math.round((c.width - logoMeta.width) / 2),
        top: Math.round((area - logoMeta.height) / 2),
      },
      { input: band, left: 0, top: area },
    ])
    .png()
    .toBuffer();
  await sharp(composed)
    .png({ compressionLevel: 9, palette: true, quality: 90, effort: 10 })
    .toFile(png);
  await sharp(composed).webp({ quality: 90, effort: 6 }).toFile(webp);
  return [
    await outputRecord(png, { ...(await imageDims(png)), format: "png", quality: 90 }),
    await outputRecord(webp, { ...(await imageDims(webp)), format: "webp", quality: 90 }),
  ];
}

/** ICO container with one PNG image per size (16/32/48): each size is rendered, not scaled by the browser. */
function icoFromPngs(images: { size: number; png: Buffer }[]): Buffer {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = 6 + 16 * images.length;
  const entries = images.map(({ size, png }) => {
    const entry = Buffer.alloc(16);
    entry.writeUInt8(size >= 256 ? 0 : size, 0);
    entry.writeUInt8(size >= 256 ? 0 : size, 1);
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(png.length, 8);
    entry.writeUInt32LE(offset, 12);
    offset += png.length;
    return entry;
  });
  return Buffer.concat([header, ...entries, ...images.map(({ png }) => png)]);
}

/**
 * Lifts the brand mark off its disc: pixels close to `background` become transparent, the
 * anti-aliased rim is un-blended toward the foreground, and the result is trimmed to the mark.
 */
async function isolateMark(src: string, background: Rgb): Promise<Buffer> {
  const { data, info } = await sharp(src).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const bg = [background.r, background.g, background.b] as const;
  const noise = 14; // colour distance treated as flat background (encoder noise on the disc)
  const reach = Math.hypot(255 - bg[0], 255 - bg[1], 255 - bg[2]) * 0.55;
  // Raw RGBA buffer: every index below is in bounds (i steps by 4 over a length divisible by 4).
  const px = (index: number): number => data[index] ?? 0;
  for (let i = 0; i < data.length; i += 4) {
    if (px(i + 3) === 0) continue;
    const distance = Math.hypot(px(i) - bg[0], px(i + 1) - bg[1], px(i + 2) - bg[2]);
    const coverage = Math.min(1, Math.max(0, (distance - noise) / (reach - noise)));
    if (coverage === 0) {
      data[i + 3] = 0;
      continue;
    }
    for (let ch = 0; ch < 3; ch += 1) {
      const lifted = (px(i + ch) - (1 - coverage) * (bg[ch] ?? 0)) / coverage;
      data[i + ch] = Math.max(0, Math.min(255, Math.round(lifted)));
    }
    data[i + 3] = Math.round(px(i + 3) * coverage);
  }
  return sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } })
    .trim({ threshold: 8 })
    .png()
    .toBuffer();
}

function hexToRgb(hex: string): Rgb {
  const value = Number.parseInt(hex.replace("#", ""), 16);
  return { r: (value >> 16) & 255, g: (value >> 8) & 255, b: value & 255 };
}

/**
 * Favicon set from the isotipo. Browser icons (`compose.mark`, default "disc") are the round logo
 * trimmed to its edge on a transparent canvas; "isolated" lifts the bare mark off the disc
 * instead; no maskable icon is declared, so Android keeps the round transparent shape. The Apple
 * touch icon is the bare mark inset on an opaque square of the disc colour (iOS fills transparency
 * with black and applies its own rounded mask).
 */
async function buildFavicons(c: FaviconCompose, src: string): Promise<OutputRecord[]> {
  const background = hexToRgb(c.background);
  const isolated = await isolateMark(src, background);
  const disc = await sharp(src).trim({ threshold: 8 }).png().toBuffer();
  const browserMark = c.mark === "isolated" ? isolated : disc;
  const fitted = (input: Buffer, size: number, inset: number): Promise<Buffer> =>
    sharp(input)
      .resize({
        width: Math.round(size * (1 - 2 * inset)),
        height: Math.round(size * (1 - 2 * inset)),
        fit: "contain",
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      })
      .png()
      .toBuffer();
  const transparent = async (size: number): Promise<Buffer> =>
    sharp({
      create: {
        width: size,
        height: size,
        channels: 4,
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      },
    })
      .composite([{ input: await fitted(browserMark, size, c.inset ?? 0), gravity: "centre" }])
      .png({ compressionLevel: 9 })
      .toBuffer();
  const onBackground = async (size: number): Promise<Buffer> =>
    sharp({ create: { width: size, height: size, channels: 3, background: c.background } })
      .composite([{ input: await fitted(isolated, size, c.appleInset ?? 0.1), gravity: "centre" }])
      .png({ compressionLevel: 9 })
      .toBuffer();

  const files: OutputRecord[] = [];
  const write = async (
    name: string,
    buffer: Buffer,
    dims: { width: number; height: number },
    format: string,
  ): Promise<void> => {
    const abs = join(publicDir, name);
    writeFileSync(abs, buffer);
    files.push(await outputRecord(abs, { ...dims, format, quality: null }));
  };
  const ico = await Promise.all(
    [16, 32, 48].map(async (size) => ({ size, png: await transparent(size) })),
  );
  await write("favicon.ico", icoFromPngs(ico), { width: 48, height: 48 }, "ico");
  await write("favicon.png", await transparent(512), { width: 512, height: 512 }, "png");
  await write("apple-touch-icon.png", await onBackground(180), { width: 180, height: 180 }, "png");
  await write("icon-192.png", await transparent(192), { width: 192, height: 192 }, "png");
  await write("icon-512.png", await transparent(512), { width: 512, height: 512 }, "png");
  const versioned = (path: string): string => {
    const record = files.find((file) => file.file === `public${path}`);
    return record ? `${path}?v=${record.sha256.slice(0, 8)}` : path;
  };
  const webmanifest = {
    name: "Pequeverso",
    short_name: "Pequeverso",
    lang: "es",
    start_url: "/",
    display: "browser",
    background_color: c.background,
    theme_color: "#003068",
    icons: [
      { src: versioned("/icon-192.png"), sizes: "192x192", type: "image/png", purpose: "any" },
      { src: versioned("/icon-512.png"), sizes: "512x512", type: "image/png", purpose: "any" },
    ],
  };
  writeFileSync(
    join(publicDir, "manifest.webmanifest"),
    `${JSON.stringify(webmanifest, null, 2)}\n`,
  );
  return files;
}

const VIDEO_SCALE = "scale=w='if(gte(iw,ih),-2,720)':h='if(gte(iw,ih),720,-2)'";
const MP4_CRF_LADDER = [26, 28, 30, 32];
const WEBM_CRF_LADDER = [33, 37, 41];

function ffmpegArgs(src: string, encode: VideoEncode, codecArgs: string[], out: string): string[] {
  const filters = `${VIDEO_SCALE},fps=${encode.fps},format=${encode.pixelFormat}`;
  const head = ["-y", "-v", "error", "-i", src, "-t", String(encode.maxSeconds), "-vf", filters];
  return [...head, ...codecArgs, "-an", "-map_metadata", "-1", out];
}

function mp4Args(encode: VideoEncode, crf: number): string[] {
  const gop = String(encode.gop);
  const rate = ["-maxrate", encode.maxrate, "-bufsize", encode.bufsize];
  const keyframes = [
    "-g",
    gop,
    "-keyint_min",
    gop,
    "-sc_threshold",
    "0",
    "-movflags",
    "+faststart",
  ];
  return [
    "-c:v",
    "libx264",
    "-profile:v",
    encode.profile,
    "-preset",
    "slow",
    "-crf",
    String(crf),
    ...rate,
    ...keyframes,
  ];
}

function webmArgs(encode: VideoEncode, crf: number): string[] {
  const quality = ["-b:v", "0", "-crf", String(crf), "-row-mt", "1", "-deadline", "good"];
  return ["-c:v", "libvpx-vp9", ...quality, "-g", String(encode.gop)];
}

function findExisting(groupDir: string, prefix: string, suffix: string): string | undefined {
  if (!existsSync(groupDir)) return undefined;
  const name = readdirSync(groupDir).find((f) => f.startsWith(prefix) && f.endsWith(suffix));
  return name ? join(groupDir, name) : undefined;
}

// The final crf is part of the file name so a skipped (already built) clip reports the crf it was
// actually encoded with; hash8 covers the source and the other parameters. The ceiling is enforced by
// stepping crf up the ladder; returns undefined when even the last step is too large.
function encodeLadder(
  item: SourceItem,
  target: { label: string; prefix: string; suffix: string },
  ladder: readonly number[],
  ceiling: number,
  encodeAt: (crf: number, file: string) => void,
): Encoded | undefined {
  const groupDir = join(mediaDir, item.group);
  const existing = findExisting(groupDir, target.prefix, target.suffix);
  if (existing && !FORCE) return { file: existing, crf: Number(/-crf(\d+)-/.exec(existing)?.[1]) };
  if (existing) rmSync(existing);
  mkdirSync(groupDir, { recursive: true });
  for (const crf of ladder) {
    const file = join(groupDir, `${target.prefix}${crf}${target.suffix}`);
    encodeAt(crf, file);
    if (statSync(file).size <= ceiling) {
      if (VERBOSE) log(`  wrote ${relRepo(file)}`);
      return { file, crf };
    }
    rmSync(file);
    log(`  ${item.id}: ${target.label} at crf ${crf} is above ${mb(ceiling)}`);
  }
  return undefined;
}

function encodeMp4(
  item: SourceItem,
  src: string,
  sourceSha: string,
  encode: VideoEncode,
): Encoded | undefined {
  const target = {
    label: "mp4",
    prefix: `${slug(item.id)}-crf`,
    suffix: `-${paramsHash(sourceSha, encode)}.mp4`,
  };
  const encodeAt = (crf: number, file: string): void =>
    void run(ffmpegBin, ffmpegArgs(src, encode, mp4Args(encode, crf), file));
  return encodeLadder(item, target, MP4_CRF_LADDER, MAX_VIDEO_BYTES, encodeAt);
}

// Optional WebM (VP9, constant quality). Kept only when it is not larger than the mp4.
function encodeWebm(
  item: SourceItem,
  src: string,
  sourceSha: string,
  encode: VideoEncode,
  mp4: string,
): Encoded | undefined {
  const params = {
    ...encode,
    codec: "vp9",
    profile: null,
    crf: WEBM_CRF_LADDER[0],
    maxrate: null,
    bufsize: null,
  };
  const target = {
    label: "webm",
    prefix: `${slug(item.id)}-vp9-crf`,
    suffix: `-${paramsHash(sourceSha, params)}.webm`,
  };
  const encodeAt = (crf: number, file: string): void =>
    void run(ffmpegBin, ffmpegArgs(src, encode, webmArgs(encode, crf), file));
  const built = encodeLadder(item, target, WEBM_CRF_LADDER, statSync(mp4).size, encodeAt);
  if (!built) log(`  ${item.id}: webm skipped (larger than the mp4 at every crf)`);
  return built;
}

function pruneWebm(item: SourceItem): void {
  const stale = findExisting(join(mediaDir, item.group), `${slug(item.id)}-vp9-`, ".webm");
  if (stale) rmSync(stale);
}

// Poster: a frame from the master at posterAt seconds, resized like a "poster" role image.
async function buildPosters(
  item: SourceItem,
  src: string,
  sourceSha: string,
  v: VideoOptions,
): Promise<OutputRecord[]> {
  const posterRole = sources.roles.poster ?? fail("sources.json needs a poster role");
  const frame = run(ffmpegBin, [
    "-v",
    "error",
    "-ss",
    String(v.posterAt),
    "-i",
    src,
    "-frames:v",
    "1",
    "-f",
    "image2pipe",
    "-vcodec",
    "png",
    "-",
  ]);
  const outputs: OutputRecord[] = [];
  for (const width of v.posterWidths || posterRole.widths) {
    const params = { poster: true, posterAt: v.posterAt, width, quality: posterRole.quality };
    const phash = paramsHash(sourceSha, params);
    const file = join(mediaDir, item.group, `${slug(item.id)}-poster-w${width}-${phash}.webp`);
    if (!existsSync(file) || FORCE) {
      await sharp(frame)
        .resize({ width, withoutEnlargement: true })
        .webp({ quality: posterRole.quality, effort: 6 })
        .toFile(file);
    }
    outputs.push(
      await outputRecord(file, {
        ...(await imageDims(file)),
        format: "webp",
        quality: posterRole.quality,
      }),
    );
  }
  return outputs;
}

async function buildVideo(
  item: SourceItem,
  src: string,
  sourceSha: string,
): Promise<{ outputs: OutputRecord[]; video: Record<string, unknown> }> {
  const v: VideoOptions = {
    maxSeconds: 15,
    posterAt: 1,
    posterWidths: [480, 720],
    webm: false,
    ...item.video,
  };
  const probe = ffprobe(src);
  const duration = Math.min(probe.duration, v.maxSeconds);
  const encode: VideoEncode = {
    codec: "h264",
    profile: "high",
    pixelFormat: "yuv420p",
    shortSide: 720,
    fps: 30,
    crf: MP4_CRF_LADDER[0] ?? 26,
    maxrate: "1500k",
    bufsize: "3000k",
    gop: 60,
    audio: "stripped",
    maxSeconds: v.maxSeconds,
  };
  const mp4 =
    encodeMp4(item, src, sourceSha, encode) ?? fail(`${item.id}: mp4 still above ${MAX_VIDEO_MB}`);
  const dims = ffprobe(mp4.file);
  const size = { width: dims.width, height: dims.height };
  const outputs = [
    await outputRecord(mp4.file, { ...size, format: "mp4", quality: `crf${mp4.crf}` }),
  ];
  if (!v.webm) pruneWebm(item);
  const webm = v.webm ? encodeWebm(item, src, sourceSha, encode, mp4.file) : undefined;
  if (webm)
    outputs.push(
      await outputRecord(webm.file, { ...size, format: "webm", quality: `crf${webm.crf}` }),
    );
  outputs.push(...(await buildPosters(item, src, sourceSha, v)));
  return {
    outputs,
    video: {
      ...encode,
      crf: mp4.crf,
      sourceDuration: Math.round(probe.duration * 1000) / 1000,
      duration: Math.round(duration * 1000) / 1000,
      trimmed: probe.duration > v.maxSeconds,
      posterAt: v.posterAt,
      webm: Boolean(webm),
      ...(webm ? { webmCodec: "vp9", webmCrf: webm.crf } : {}),
    },
  };
}

async function buildItem(item: SourceItem): Promise<ManifestItem> {
  const src = sourceAbs(item.source);
  const bytes = statSync(src).size;
  const sourceSha = sha256File(src);
  const kind = item.role === "video" ? "video" : "image";
  const sourceMeta = kind === "video" ? ffprobe(src) : await sharp(src).metadata();
  const record: ManifestItem = {
    id: item.id,
    role: item.role,
    page: item.page,
    kind,
    source: {
      library: item.source.library,
      path: item.source.path,
      sha256: sourceSha,
      bytes,
      width: sourceMeta.width,
      height: sourceMeta.height,
    },
    provenance: resolveProvenance(item),
    rights: resolveRights(item),
    alt: item.alt,
    outputs: [],
  };
  if (item.text) record.text = item.text;
  if (item.compose?.kind === "og-card") record.outputs = await buildOgCard(item, item.compose, src);
  else if (item.compose?.kind === "favicons")
    record.outputs = await buildFavicons(item.compose, src);
  else if (kind === "video") {
    const built = await buildVideo(item, src, sourceSha);
    record.outputs = built.outputs;
    record.video = built.video;
  } else record.outputs = await buildImage(item, src, sourceSha);
  return record;
}

async function buildAllItems(previousById: Map<string, ManifestItem>): Promise<ManifestItem[]> {
  const ids = new Set<string>();
  const items: ManifestItem[] = [];
  for (const item of sources.items) {
    if (ids.has(item.id)) fail(`duplicate id ${item.id}`);
    ids.add(item.id);
    if (!selected(item)) {
      const prev = previousById.get(item.id);
      if (prev) items.push(prev);
      else log(`  skip ${item.id} (not selected, no previous record)`);
      continue;
    }
    const record = await buildItem(item);
    const size = record.outputs.reduce((n, o) => n + o.bytes, 0);
    log(
      `${record.id.padEnd(20)} ${String(record.outputs.length).padStart(2)} outputs ${mb(size).padStart(9)}`,
    );
    items.push(record);
  }
  return items;
}

function pruneUndeclared(declared: Set<string>): void {
  for (const file of walk(mediaDir)) {
    const rel = relRepo(file);
    if (declared.has(rel)) continue;
    rmSync(file);
    log(`  pruned ${rel}`);
  }
}

async function main(): Promise<void> {
  const previous: Manifest = existsSync(manifestPath)
    ? readJson<Manifest>(manifestPath)
    : { items: [] };
  const previousById = new Map(previous.items.map((i) => [i.id, i]));
  const started = Date.now();
  const items = await buildAllItems(previousById);
  if (ONLY && items.length !== sources.items.length) {
    log(
      "note: partial build (--only) without previous records for the other ids; manifest is incomplete",
    );
  }

  const declared = new Set(items.flatMap((i) => i.outputs.map((o) => o.file)));
  if (PRUNE && !ONLY) pruneUndeclared(declared);

  let total = 0;
  for (const file of walk(mediaDir)) total += statSync(file).size;
  const manifest = {
    $schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    generator: `tools/media/media-build.ts v${PIPELINE_VERSION} (sharp ${sharp.versions.sharp}, libvips ${sharp.versions.vips})`,
    extras: ["public/manifest.webmanifest"],
    items,
  };
  ensureDir(manifestPath);
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  log(
    `\nmedia-build: ${items.length} items, ${declared.size} outputs, public/media ${mb(total)} in ${((Date.now() - started) / 1000).toFixed(1)} s`,
  );
  if (total > MAX_TOTAL_BYTES) fail(`public/media exceeds ${mb(MAX_TOTAL_BYTES)}`);
}

await main();
