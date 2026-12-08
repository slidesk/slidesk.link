import { Elysia } from "elysia";
import { gunzip } from "../services/untar";
import { build, kept, serve, throttled } from "./playground";

// the forges whose public repositories a talk may be read from; a fixed list,
// so slidesk.link never fetches a host a visitor chose (SSRF)
const FORGES: Record<string, "github" | "gitlab" | "forgejo"> = {
  "github.com": "github",
  "gitlab.com": "gitlab",
  "codeberg.org": "forgejo",
};

// a file or folder name; addons are named @owner__name
const NAME = "[\\w@-][\\w.@-]*";
// the text of a talk, as in the playground, and its pictures, fonts and media;
// the templates and themes, whose files slidesk lists itself, and the plugins
// of the talk or of a theme: their plugin.json, scripts and HTML (slidesk reads
// only files of the talk for them, and their scripts run in the sandboxed page
// only); the components of the talk and of its themes, which slidesk runs in
// QuickJS (no file, network nor process); never another .mjs
const ALLOWED = new RegExp(
  `^(${NAME}/)*(${NAME}\\.(md|sdf|css|png|jpe?g|gif|svg|webp|avif|ico|woff2?|ttf|otf|mp3|mp4|webm)|[\\w-]+\\.lang\\.json|slidesk\\.toml)$` +
    `|^(templates|themes)/(?!(.*/)?plugins/)(${NAME}/)*${NAME}\\.(sdt|js)$` +
    `|^(themes/${NAME}/)?plugins/(${NAME}/)+(plugin\\.json|${NAME}\\.(js|html))$` +
    `|^(themes/${NAME}/)?components/${NAME}\\.mjs$`,
);
const MAX_FILES = 300;
// ponytail: up to MAX_KEPT talks this big stay in memory 50 min; cap the
// bytes kept, not the count, if memory runs short
const MAX_TALK = 50 * 1024 * 1024;
// ponytail: the whole repository is unpacked in memory, MAX_RENDERING at a
// time; stream the tar and keep only the folder if repositories get bigger
const MAX_ARCHIVE = 100 * 1024 * 1024;

type Source = { archive: string; rest: string };

/**
 * `<host>/<owner>/<repo>[@ref]/<rest>`, on GitLab `<host>/<group…>/<repo>[@ref]/-/<rest>`
 * (groups nest there, so `-` says where the repository ends). The rest is
 * the talk's folder, or a file of the talk.
 */
export const parse = (path: string): Source | undefined => {
  const [host, ...segments] = path.split("/").filter(Boolean);
  const forge = FORGES[host];
  if (!forge) return undefined;
  const dash = forge === "gitlab" ? segments.indexOf("-") : -1;
  const repoPath = dash > 0 ? segments.slice(0, dash) : segments.slice(0, 2);
  const rest = segments.slice(dash > 0 ? dash + 1 : 2).join("/");
  if (repoPath.length < 2 || rest.split("/").some((s) => s.startsWith(".")))
    return undefined;
  const [name, ref = "HEAD"] = repoPath.pop()?.split("@") ?? [];
  const valid = /^[\w.-]+$/;
  if (![...repoPath, name, ref].every((s) => valid.test(s))) return undefined;
  const repo = `https://${host}/${[...repoPath, name].join("/")}`;
  const archive = {
    github: `${repo}/archive/${ref}.tar.gz`,
    gitlab: `${repo}/-/archive/${ref}/${name}-${ref}.tar.gz`,
    forgejo: `${repo}/archive/${ref}.tar.gz`,
  }[forge];
  return { archive, rest };
};

/** The folders `rest` can be read as, deepest first, with what is left of it. */
const folders = (rest: string) => {
  const parts = rest.split("/").filter(Boolean);
  return parts
    .map((_, n) => n)
    .concat(parts.length)
    .reverse()
    .map((n) => ({
      dir: parts.slice(0, n).join("/"),
      file: parts.slice(n).join("/"),
    }));
};

/**
 * The talk of a gzipped tarball of a repository that `rest` is or is in: the
 * deepest of its folders holding a main.md (or main.sdf), and its files.
 */
export const talkFiles = async (
  tarball: Blob | ReadableStream,
  rest: string,
) => {
  const entries = new Map<string, Blob>();
  // forges put the whole repository under one folder: repo-<sha>/
  for (const [entry, blob] of await new Bun.Archive(
    await gunzip(tarball, MAX_ARCHIVE),
  ).files())
    entries.set(entry.slice(entry.indexOf("/") + 1), blob);
  const talk = folders(rest).find(({ dir }) =>
    ["main.md", "main.sdf"].some((main) =>
      entries.has(dir ? `${dir}/${main}` : main),
    ),
  );
  if (!talk) throw new Error(`no main.md in /${rest} nor above it`);
  const prefix = talk.dir ? `${talk.dir}/` : "";
  const files: Record<string, Uint8Array> = {};
  let size = 0;
  for (const [name, blob] of entries) {
    if (!name.startsWith(prefix)) continue;
    const local = name.slice(prefix.length);
    if (!ALLOWED.test(local)) continue;
    size += blob.size;
    if (size > MAX_TALK) throw new Error(`at most ${MAX_TALK >> 20} MB`);
    files[local] = await blob.bytes();
    if (Object.keys(files).length > MAX_FILES)
      throw new Error(`at most ${MAX_FILES} files`);
  }
  return { ...talk, files };
};

// the talks built, by archive and folder, then by language
// ponytail: built again once forgotten (50 min), a new commit shows up then;
// key by commit SHA if forges are hit too often
const built = new Map<string, Map<string, string>>();

const text = (status: number, body: string) =>
  new Response(body, { status, headers: { "Content-Type": "text/plain" } });

/** Only a page is in a language: the other files are the latest build's. */
const builtFor = (archive: string, dir: string, page: boolean, lang = "") => {
  const key = `${archive}|${dir}`;
  const ids = built.get(key);
  if (!ids) return undefined;
  for (const [l, id] of ids) if (!kept(id)) ids.delete(l);
  if (!ids.size) built.delete(key);
  return page ? ids.get(lang) : [...ids.values()].at(-1);
};

// served under /render itself, not redirected to /preview: a reload of the
// talk, even after its preview is forgotten, builds it again
const repo = new Elysia().get("/render/*", async ({ request, server }) => {
  const url = new URL(request.url);
  const path = decodeURIComponent(url.pathname.slice("/render/".length));
  const lang = url.searchParams.get("lang") ?? undefined;
  if (lang && !/^[a-z]{2}(-[A-Za-z]{2})?$/.test(lang))
    return text(400, "lang: like fr or en-US");
  const source = parse(path);
  if (!source)
    return text(
      404,
      `not a talk: /render/<${Object.keys(FORGES).join("|")}>/<owner>/<repo>[@ref]/<folder>`,
    );
  const { archive, rest } = source;
  // the relative URLs of the talk (slidesk.css…) need the trailing slash
  // ?fresh builds again, without waiting for the build kept to be forgotten
  const fresh = url.searchParams.has("fresh");
  const respond = (id: string, file: string) => {
    if (file || url.pathname.endsWith("/")) return serve(id, file);
    // the build just made is the one kept: the redirect needs no other
    url.searchParams.delete("fresh");
    return Response.redirect(`${url.pathname}/${url.search}`, 302);
  };

  for (const { dir, file } of fresh ? [] : folders(rest)) {
    const page = file === "" || file === "index.html";
    const id = builtFor(archive, dir, page, lang);
    if (!id) continue;
    const response = respond(id, file);
    // a file missing from a talk is missing: only a page builds again
    if (response.status !== 404 || !page) return response;
  }

  if (throttled(request, server))
    return text(429, "too many renders, wait a minute");
  let talk: Awaited<ReturnType<typeof talkFiles>>;
  try {
    const response = await fetch(archive, {
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok || !response.body)
      return text(404, `repository not found (${response.status})`);
    talk = await talkFiles(response.body, rest);
  } catch (e) {
    return text(400, e instanceof Error ? e.message : String(e));
  }
  const result = await build(talk.files, lang);
  if ("error" in result) return text(result.status, result.error);
  const key = `${archive}|${talk.dir}`;
  const ids = built.get(key) ?? new Map<string, string>();
  ids.delete(lang ?? ""); // the latest last, for the files of any language
  built.set(key, ids.set(lang ?? "", result.id));
  return respond(result.id, talk.file);
});

export default repo;
