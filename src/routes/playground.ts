import type { Server } from "bun";
import { Elysia, t } from "elysia";
import render, { type RenderFiles } from "slidesk/render";
import { isValidUuid } from "../services/paths";

// what a visitor may send: the talk's text; its templates and themes, whose
// files slidesk lists itself; and its plugins' plugin.json, scripts and HTML
// (slidesk reads only files of the talk for them); scripts run in the
// sandboxed page only. Its components too, which slidesk runs in QuickJS (no
// file, network nor process); never another .mjs
const ALLOWED =
  /^(themes\/[\w@-]+\/)?components\/[\w-]+\.mjs$|^([\w-]+\/)*[\w-]+\.(md|sdf|css)$|^[\w-]+\.lang\.json$|^slidesk\.toml$|^(templates|themes)\/(?!(.*\/)?plugins\/)([\w@-]+\/)*[\w-]+\.(sdt|js|css|md)$|^(themes\/[\w@-]+\/)?plugins\/([\w@-]+\/)+(plugin\.json|[\w-]+\.(js|html|css))$/;
const MAX_FILES = 50;
const MAX_BYTES = 256 * 1024;
// each render is a process: a few at a time, the others are told to retry
const MAX_RENDERING = 4;
const PER_MINUTE = 30;
// a talk's length: a talk shown from /render is not built again while given
const KEEP_MS = 50 * 60 * 1000;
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
  if (bad)
    return `${bad}: only .md, .sdf, .css, .lang.json, slidesk.toml, templates, themes, plugins and components`;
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

/** A file of a kept preview, sandboxed; a 404 when there is none. */
export const serve = (id: string, path: string) => {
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

/** The address of a visitor; behind the proxy, its first hop. */
const clientIp = (request: Request, server: Server<unknown> | null) =>
  request.headers.get("x-forwarded-for")?.split(",")[0].trim() ||
  server?.requestIP(request)?.address ||
  "unknown";

/** Counts a render of the visitor; true once past PER_MINUTE. */
export const throttled = (
  request: Request,
  server: Server<unknown> | null,
): boolean => {
  const now = Date.now();
  forget(now);
  const ip = clientIp(request, server);
  const times = hits.get(ip) ?? [];
  if (times.length >= PER_MINUTE) return true;
  hits.set(ip, [...times, now]);
  return false;
};

/** Whether a preview is still kept. */
export const kept = (id: string) => previews.has(id);

/** Builds a talk and keeps it as a preview; why not, with a status, if it cannot. */
export const build = async (
  files: RenderFiles,
  lang?: string,
): Promise<{ id: string } | { status: number; error: string }> => {
  if (rendering >= MAX_RENDERING)
    return { status: 503, error: "busy, retry in a second" };
  rendering += 1;
  try {
    const built = await render(files, { lang, timeout: 5000 });
    const id = Bun.randomUUIDv7();
    previews.set(id, { files: built, at: Date.now() });
    return { id };
  } catch (e) {
    return { status: 400, error: e instanceof Error ? e.message : String(e) };
  } finally {
    rendering -= 1;
  }
};

const playground = new Elysia()
  .post(
    "/api/playground/render",
    async ({ body, request, server, set }) => {
      if (throttled(request, server)) {
        set.status = 429;
        return { error: "too many renders, wait a minute" };
      }
      const refused = refusal(body.files);
      if (refused) {
        set.status = 400;
        return { error: refused };
      }
      const built = await build(body.files, body.lang);
      if ("error" in built) {
        set.status = built.status;
        if (built.status === 503) set.headers["retry-after"] = "1";
        return { error: built.error };
      }
      return { id: built.id, url: `/preview/${built.id}/` };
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
