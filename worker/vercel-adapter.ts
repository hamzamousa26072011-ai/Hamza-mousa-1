// Minimal adapter that runs a Vercel/Node-style `(req, res)` handler inside a
// Cloudflare Worker and turns what it writes into a fetch Response.
// Supports what this project's api/*.ts functions use: req.method/url/headers/
// body/query, res.setHeader/getHeader/status/json/send/write/end/writeHead.

export type VercelHandler = (req: any, res: any) => unknown;

async function readBody(request: Request): Promise<unknown> {
  if (request.method === "GET" || request.method === "HEAD") return undefined;
  const type = request.headers.get("content-type") || "";
  const text = await request.text();
  if (!text) return undefined;
  if (type.includes("application/json")) {
    try {
      return JSON.parse(text);
    } catch {
      return text;
    }
  }
  if (type.includes("application/x-www-form-urlencoded")) {
    return Object.fromEntries(new URLSearchParams(text));
  }
  return text;
}

export async function runVercelHandler(
  handler: VercelHandler,
  request: Request,
  ctx: ExecutionContext,
  extraHeaders: Record<string, string> = {}
): Promise<Response> {
  const url = new URL(request.url);
  const headers: Record<string, string> = {};
  request.headers.forEach((v, k) => (headers[k.toLowerCase()] = v));

  const req = {
    method: request.method,
    url: url.pathname + url.search,
    headers,
    query: Object.fromEntries(url.searchParams),
    body: await readBody(request),
  };

  const outHeaders = new Headers(extraHeaders);
  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
  const writer = writable.getWriter();
  const encoder = new TextEncoder();

  let resolveResponse!: (r: Response) => void;
  const responsePromise = new Promise<Response>((r) => (resolveResponse = r));
  let committed = false;
  let ended = false;

  const commit = () => {
    if (committed) return;
    committed = true;
    const noBody = res.statusCode === 204 || res.statusCode === 304 || request.method === "HEAD";
    resolveResponse(new Response(noBody ? null : readable, { status: res.statusCode, headers: outHeaders }));
  };
  const toBytes = (chunk: unknown) =>
    chunk instanceof Uint8Array ? chunk : encoder.encode(typeof chunk === "string" ? chunk : String(chunk));

  const res: any = {
    statusCode: 200,
    get headersSent() {
      return committed;
    },
    setHeader(name: string, value: string | number | string[]) {
      outHeaders.set(name, Array.isArray(value) ? value.join(", ") : String(value));
      return res;
    },
    getHeader(name: string) {
      return outHeaders.get(name) ?? undefined;
    },
    removeHeader(name: string) {
      outHeaders.delete(name);
    },
    writeHead(code: number, hdrs?: Record<string, string>) {
      res.statusCode = code;
      if (hdrs) for (const [k, v] of Object.entries(hdrs)) res.setHeader(k, v);
      return res;
    },
    status(code: number) {
      res.statusCode = code;
      return res;
    },
    write(chunk: unknown) {
      if (ended) return false;
      commit();
      writer.write(toBytes(chunk)).catch(() => {});
      return true;
    },
    end(chunk?: unknown) {
      if (ended) return res;
      if (chunk !== undefined && chunk !== null) res.write(chunk);
      ended = true;
      commit();
      writer.close().catch(() => {});
      return res;
    },
    send(body: unknown) {
      if (body !== null && typeof body === "object" && !(body instanceof Uint8Array)) return res.json(body);
      if (!outHeaders.has("content-type")) res.setHeader("Content-Type", "text/html; charset=utf-8");
      return res.end(body ?? "");
    },
    json(body: unknown) {
      if (!outHeaders.has("content-type")) res.setHeader("Content-Type", "application/json; charset=utf-8");
      return res.end(JSON.stringify(body));
    },
    /** Sends a stream as the body as it is: the runtime relays it, with no work per chunk here. */
    respondWith(body: ReadableStream<Uint8Array>) {
      if (committed) return res;
      committed = true;
      ended = true;
      writer.close().catch(() => {});
      resolveResponse(new Response(body, { status: res.statusCode, headers: outHeaders }));
      return res;
    },
    flushHeaders() {
      commit();
    },
    on() {
      return res;
    },
  };

  const run = (async () => {
    try {
      await handler(req, res);
    } catch (err) {
      console.error(err);
      if (!committed) {
        res.statusCode = 500;
        outHeaders.set("Content-Type", "application/json; charset=utf-8");
        res.end(JSON.stringify({ error: "Internal Server Error" }));
      }
    }
    if (!ended) res.end();
  })();
  ctx.waitUntil(run);

  return responsePromise;
}
