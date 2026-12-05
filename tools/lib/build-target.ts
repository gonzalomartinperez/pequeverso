/**
 * Hostinger's Node.js Web App builder runs `next build` from a working directory under
 * `/hbuilds/`. Production is always `output: "standalone"` (ADR-0010); this detection only decides
 * whether verification-only builds (the state gallery) are refused.
 */
export function isHostingerNodeBuilder(cwd: string = process.cwd()): boolean {
  return cwd.replace(/\\/g, "/").includes("/hbuilds/");
}
