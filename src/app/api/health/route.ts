import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Liveness and revision probe (`GET /api/health/`; contract and limits in docs/reference/slo.md).
 * The standalone server runs from the directory that holds `public/` (tools/start.ts), so the
 * build record written by tools/build-info.ts is read from there at request time. The body carries
 * a revision and a build time only: no secret, no environment value, no user data.
 */
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const NO_STORE = { "Cache-Control": "no-store" };

type BuildRecord = { revision: string; builtAt: string };

/** The build record, or null when it is missing, malformed or carries no real commit. */
function readBuildRecord(): BuildRecord | null {
  try {
    const raw: unknown = JSON.parse(
      readFileSync(join(process.cwd(), "public", "build-info.json"), "utf8"),
    );
    if (typeof raw !== "object" || raw === null) return null;
    const { sha, builtAt } = raw as Record<string, unknown>;
    if (typeof sha !== "string" || !sha || sha === "unknown") return null;
    return { revision: sha, builtAt: typeof builtAt === "string" ? builtAt : "unknown" };
  } catch {
    return null;
  }
}

export function GET(): Response {
  const record = readBuildRecord();
  const ready = record !== null;
  return Response.json(
    {
      status: ready ? "ok" : "unavailable",
      ready,
      revision: record?.revision ?? "unknown",
      builtAt: record?.builtAt ?? "unknown",
    },
    { status: ready ? 200 : 503, headers: NO_STORE },
  );
}

function methodNotAllowed(): Response {
  return new Response(null, { status: 405, headers: { ...NO_STORE, Allow: "GET, HEAD" } });
}

export {
  methodNotAllowed as DELETE,
  methodNotAllowed as OPTIONS,
  methodNotAllowed as PATCH,
  methodNotAllowed as POST,
  methodNotAllowed as PUT,
};
