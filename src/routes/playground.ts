import { Elysia, t } from "elysia";
import render from "slidesk/render";
import { isValidUuid } from "../services/paths";

// what a visitor may send: the talk's text, never a plugin or a component,
// which name files to read or code to run while the talk is built
const ALLOWED =
  /^([\w-]+\/)*[\w-]+\.(md|sdf|css)$|^[\w-]+\.lang\.json$|^slidesk\.toml$/;
const MAX_FILES = 50;
const MAX_BYTES = 256 * 1024;
// each render is a process: a few at a time, the others are told to retry
const MAX_RENDERING = 4;
const PER_MINUTE = 30;
const KEEP_MS = 10 * 60 * 1000;
const MAX_KEPT = 200;

type Rendered = { files: Record<string, Uint8Array>; at: number };

// ponytail: in memory, one instance; a shared store if slidesk.link scales out
const previews = new Map<string, Rendered>();
const hits = new Map<string, number[]>();
let rendering = 0;

const forget = (now: number) => {
  for (const [id, { at }] of previews)
    if (now - at > KEEP_MS || previews.size > MAX_KEPT) previews.delete(id);
  for (const [ip, times] of hits) {
    const recent = times.filter((time) => now - time < 60_000);
    if (recent.length) hits.set(ip, recent);
    else hits.delete(ip);
  }
};

const refusal = (files: Record<string, string>) => {
  const names = Object.keys(files);
  if (names.length > MAX_FILES) return `at most ${MAX_FILES} files`;
  const bad = names.find((name) => !ALLOWED.test(name));
  if (bad) return `${bad}: only .md, .sdf, .css, .lang.json and slidesk.toml`;
  const size = names.reduce((sum, name) => sum + files[name].length, 0);
  if (size > MAX_BYTES) return `at most ${MAX_BYTES / 1024} KB`;
  return undefined;
};

// a preview is the talk of a stranger: its own origin (CSP sandbox), so its
// scripts cannot reach the cookies nor the pages of slidesk.link
const PREVIEW_HEADERS = {
  "Content-Security-Policy": "sandbox allow-scripts allow-popups",
  "X-Content-Type-Options": "nosniff",
  "Cache-Control": "no-store",
};

const serve = (id: string, path: string) => {
  const preview = isValidUuid(id) ? previews.get(id) : undefined;
  const data = preview?.files[path || "index.html"];
  if (!data) return new Response("", { status: 404 });
  return new Response(data, {
    headers: {
      ...PREVIEW_HEADERS,
      "Content-Type": Bun.file(path || "index.html").type,
    },
  });
};

const playground = new Elysia()
  .post(
    "/api/playground/render",
    async ({ body, request, server, set }) => {
      const now = Date.now();
      forget(now);
      // behind the proxy, the address of the visitor is its first hop
      const ip =
        request.headers.get("x-forwarded-for")?.split(",")[0].trim() ||
        server?.requestIP(request)?.address ||
        "unknown";
      const times = hits.get(ip) ?? [];
      if (times.length >= PER_MINUTE) {
        set.status = 429;
        return { error: "too many renders, wait a minute" };
      }
      hits.set(ip, [...times, now]);
      const refused = refusal(body.files);
      if (refused) {
        set.status = 400;
        return { error: refused };
      }
      if (rendering >= MAX_RENDERING) {
        set.status = 503;
        set.headers["retry-after"] = "1";
        return { error: "busy, retry in a second" };
      }
      rendering += 1;
      try {
        const files = await render(body.files, {
          lang: body.lang,
          timeout: 5000,
        });
        const id = Bun.randomUUIDv7();
        previews.set(id, { files, at: now });
        return { id, url: `/preview/${id}/` };
      } catch (e) {
        set.status = 400;
        return { error: e instanceof Error ? e.message : String(e) };
      } finally {
        rendering -= 1;
      }
    },
    {
      body: t.Object({
        files: t.Record(t.String(), t.String()),
        lang: t.Optional(t.String({ pattern: "^[a-z]{2}(-[A-Za-z]{2})?$" })),
      }),
    },
  )
  // the relative URLs of the talk (slidesk.css…) need the trailing slash;
  // elysia matches both with and without the slash
  .get("/preview/:id", ({ params: { id }, request, redirect }) =>
    new URL(request.url).pathname.endsWith("/")
      ? serve(id, "")
      : redirect(`/preview/${id}/`),
  )
  .get("/preview/:id/*", ({ params }) => serve(params.id, params["*"]));

export default playground;
