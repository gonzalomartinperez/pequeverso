import {
  createMetaCapiRelay,
  MAX_BODY_BYTES,
  type MetaCapiRelay,
  metaCapiOptionsFromEnv,
  pickClientIp,
  readBodyCapped,
} from "../../../../features/tracking/adapters/server/meta-capi.ts";

/**
 * Meta Conversions API relay (`POST /api/meta/events/`). The
 * validation, dedup payload and upstream call live in `src/features/tracking/adapters/server/meta-capi.ts`; environment is
 * read at request time so the token never enters a build.
 */
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const NO_STORE = { "Cache-Control": "no-store" };
const REQUEST_ID_HEADER = "X-Request-Id";

let relay: MetaCapiRelay | null = null;
let relayKey = "";

function currentRelay(): MetaCapiRelay {
  const options = metaCapiOptionsFromEnv(process.env);
  const key = `${options.pixelId}\n${options.accessToken}\n${options.siteUrl}`;
  if (!relay || key !== relayKey) {
    relay = createMetaCapiRelay(options);
    relayKey = key;
  }
  return relay;
}

function toResponse(
  outcome: { status: number; headers: Record<string, string>; body?: string },
  requestId: string,
): Response {
  return new Response(outcome.body ?? null, {
    status: outcome.status,
    headers: { ...outcome.headers, [REQUEST_ID_HEADER]: requestId },
  });
}

export async function POST(request: Request): Promise<Response> {
  const headers = request.headers;
  // Server-generated and opaque: an inbound id is never trusted, so it cannot carry user data.
  const requestId = crypto.randomUUID();
  const base = {
    requestId,
    method: "POST",
    contentType: headers.get("content-type") ?? undefined,
    origin: headers.get("origin") ?? undefined,
    host: headers.get("host") ?? undefined,
    ip: pickClientIp([headers.get("cf-connecting-ip"), headers.get("x-forwarded-for")]),
    userAgent: headers.get("user-agent") ?? undefined,
    cookie: headers.get("cookie") ?? undefined,
  };
  const active = currentRelay();
  if (!active.enabled) return toResponse(active.process({ ...base, bodyText: "" }), requestId);
  if (Number(headers.get("content-length") ?? 0) > MAX_BODY_BYTES) {
    return Response.json(
      { error: "size" },
      { status: 413, headers: { ...NO_STORE, [REQUEST_ID_HEADER]: requestId } },
    );
  }
  // The declared length is only a hint (chunked bodies have none): the bytes are counted as read.
  const body = await readBodyCapped(request.body, MAX_BODY_BYTES);
  if (!body.ok) {
    return Response.json(
      { error: body.reason },
      {
        status: body.reason === "size" ? 413 : 400,
        headers: { ...NO_STORE, [REQUEST_ID_HEADER]: requestId },
      },
    );
  }
  const bodyText = body.text;
  return toResponse(active.process({ ...base, bodyText }), requestId);
}

function methodNotAllowed(): Response {
  return new Response(null, { status: 405, headers: { ...NO_STORE, Allow: "POST" } });
}

export {
  methodNotAllowed as DELETE,
  methodNotAllowed as GET,
  methodNotAllowed as HEAD,
  methodNotAllowed as OPTIONS,
  methodNotAllowed as PATCH,
  methodNotAllowed as PUT,
};
