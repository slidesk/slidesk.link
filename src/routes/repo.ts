import { Elysia } from "elysia";
import { gunzip } from "../services/untar";
import { build, kept, throttled } from "./playground";

// the forges whose public repositories a talk may be read from; a fixed list,
// so slidesk.link never fetches a host a visitor chose (SSRF)
const FORGES: Record<string, "github" | "gitlab" | "forgejo"> = {
  "github.com": "github",
  "gitlab.com": "gitlab",
  "codeberg.org": "forgejo",
};

// the text of a talk, as in the playground, and its pictures, fonts and media;
// never a plugin nor a component, which would run code
const ALLOWED =
  /^([\w-][\w.-]*\/)*([\w-][\w.-]*\.(md|sdf|css|png|jpe?g|gif|svg|webp|avif|ico|woff2?|ttf|otf|mp3|mp4|webm)|[\w-]+\.lang\.json|slidesk\.toml)$/;
const MAX_FILES = 300;
const MAX_TALK = 10 * 1024 * 1024;
// ponytail: the whole repository is unpacked in memory, MAX_RENDERING at a
// time; stream the tar and keep only the folder if repositories get bigger
const MAX_ARCHIVE = 100 * 1024 * 1024;

type Source = { archive: string; dir: string };

/**
 * `<host>/<owner>/<repo>[@ref]/<dir>`, on GitLab `<host>/<group…>/<repo>[@ref]/-/<dir>`
 * (groups nest there, so `-` says where the repository ends).
 */
export const parse = (path: string): Source | undefined => {
  const [host, ...rest] = path.split("/").filter(Boolean);
  const forge = FORGES[host];
  if (!forge) return undefined;
  const dash = forge === "gitlab" ? rest.indexOf("-") : -1;
  const repoPath = dash > 0 ? rest.slice(0, dash) : rest.slice(0, 2);
  const dir = rest.slice(dash > 0 ? dash + 1 : 2).join("/");
  if (repoPath.length < 2 || dir.split("/").some((s) => s.startsWith(".")))
    return undefined;
  const [name, ref = "HEAD"] = repoPath.pop()?.split("@") ?? [];
  const valid = /^[\w.-]+$/;
  if (![...repoPath, name, ref].every((s) => valid.test(s))) return undefined;
  const repo = `https://${host}/${[...repoPath, name].join("/")}`;
  const archive = {
    github: `${repo}/archive/${ref}.tar.gz`,
    gitlab: `${repo}/-/archive/${ref}/${name}-${ref}.tar.gz${dir ? `?path=${encodeURIComponent(dir)}` : ""}`,
    forgejo: `${repo}/archive/${ref}.tar.gz`,
  }[forge];
  return { archive, dir };
};

/** The files of the talk in `dir` of the gzipped tarball of a repository. */
export const talkFiles = async (
  tarball: Blob | ReadableStream,
  dir: string,
) => {
  const entries = await new Bun.Archive(
    await gunzip(tarball, MAX_ARCHIVE),
  ).files();
  const prefix = dir ? `${dir}/` : "";
  const files: Record<string, Uint8Array> = {};
  let size = 0;
  for (const [entry, blob] of entries) {
    // forges put the whole repository under one folder: repo-<sha>/
    const name = entry.slice(entry.indexOf("/") + 1);
    if (!name.startsWith(prefix)) continue;
    const local = name.slice(prefix.length);
    if (!ALLOWED.test(local)) continue;
    size += blob.size;
    if (size > MAX_TALK) throw new Error(`at most ${MAX_TALK >> 20} MB`);
    files[local] = await blob.bytes();
    if (Object.keys(files).length > MAX_FILES)
      throw new Error(`at most ${MAX_FILES} files`);
  }
  if (!Object.keys(files).length) throw new Error(`no talk in /${dir}`);
  return files;
};

// ponytail: the URL is rendered again once its preview is forgotten (10 min),
// a new commit shows up then; key by commit SHA if forges are hit too often
const rendered = new Map<string, string>();

const text = (status: number, body: string) =>
  new Response(body, { status, headers: { "Content-Type": "text/plain" } });

const repo = new Elysia().get(
  "/render/*",
  async ({ request, server, redirect }) => {
    const url = new URL(request.url);
    const path = decodeURIComponent(url.pathname.slice("/render/".length));
    const lang = url.searchParams.get("lang") ?? undefined;
    if (lang && !/^[a-z]{2}(-[A-Za-z]{2})?$/.test(lang))
      return text(400, "lang: like fr or en-US");
    const key = `${path}?${lang ?? ""}`;
    const known = rendered.get(key);
    if (known && kept(known)) return redirect(`/preview/${known}/`);

    const source = parse(path);
    if (!source)
      return text(
        404,
        `not a talk: /render/<${Object.keys(FORGES).join("|")}>/<owner>/<repo>[@ref]/<folder>`,
      );
    if (throttled(request, server))
      return text(429, "too many renders, wait a minute");

    let files: Record<string, Uint8Array>;
    try {
      const response = await fetch(source.archive, {
        signal: AbortSignal.timeout(15_000),
      });
      if (!response.ok || !response.body)
        return text(404, `repository not found (${response.status})`);
      files = await talkFiles(response.body, source.dir);
    } catch (e) {
      return text(400, e instanceof Error ? e.message : String(e));
    }
    const built = await build(files, lang);
    if ("error" in built) return text(built.status, built.error);
    rendered.set(key, built.id);
    return redirect(`/preview/${built.id}/`);
  },
);

export default repo;
