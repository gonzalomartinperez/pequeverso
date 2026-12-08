// Verdict on one `GET /api/health/` response, shared by tools/smoke.ts and tools/check-live.ts
// (contract: docs/reference/slo.md). Pure, so a unit test can exercise every branch.
export type HealthProbe = { status: number; cacheControl: string; body: unknown };
export type HealthVerdict = { status: "pass" | "warn" | "fail"; detail: string };

/**
 * `pass` only for 200, `ready: true`, a real revision (equal to `expectedSha` when given) and
 * `no-store`. A 404 is a `warn`: the revision serving production predates the endpoint.
 */
function revisionProblem(revision: string, expectedSha: string | undefined): string[] {
  if (!revision || revision === "unknown") return ["no revision"];
  if (expectedSha && revision !== expectedSha)
    return [`revision ${revision} != expected ${expectedSha}`];
  return [];
}

export function judgeHealth(probe: HealthProbe, expectedSha?: string): HealthVerdict {
  const body = (typeof probe.body === "object" && probe.body !== null ? probe.body : {}) as {
    ready?: unknown;
    revision?: unknown;
  };
  const revision = typeof body.revision === "string" ? body.revision : "";
  const problems: string[] = [];
  if (probe.status !== 200) problems.push(`status ${probe.status}`);
  if (body.ready !== true) problems.push(`ready=${String(body.ready)}`);
  problems.push(...revisionProblem(revision, expectedSha));
  if (!/no-store/.test(probe.cacheControl))
    problems.push(`cache-control=${probe.cacheControl || "none"}`);
  if (problems.length === 0)
    return { status: "pass", detail: `ready, revision ${revision.slice(0, 12)}` };
  return { status: probe.status === 404 ? "warn" : "fail", detail: problems.join(", ") };
}

/** Fetches `<base>/api/health/` (redirects not followed) and judges it; a non-JSON body is "not ready". */
export async function probeHealth(
  base: string,
  fetchImpl: typeof fetch,
  expectedSha?: string,
): Promise<HealthVerdict> {
  const res = await fetchImpl(new URL("/api/health/", `${base}/`), {
    cache: "no-store",
    redirect: "manual",
  });
  const body: unknown = await res.json().catch(() => null);
  const cacheControl = res.headers.get("cache-control") || "";
  return judgeHealth({ status: res.status, cacheControl, body }, expectedSha);
}
