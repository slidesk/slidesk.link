// A talk read from a public repository by the browser, through the API of its
// forge: the tree of the repository, then the files of the talk

type Forge = "github" | "gitlab" | "forgejo";

// a fixed list: the page never asks a host a link chose
const FORGES: Record<string, Forge> = {
  "github.com": "github",
  "gitlab.com": "gitlab",
  "codeberg.org": "forgejo",
};

// a file or folder name; addons are named @owner__name
const NAME = "[\\w@-][\\w.@-]*";
// the text of a talk and its pictures, fonts and media; its templates and
// themes, whose files slidesk lists itself; the .json its plugins read; its plugins and their HTML; its
// components, which run in QuickJS. Nothing else is downloaded
const ALLOWED = new RegExp(
  `^(${NAME}/)*(${NAME}\\.(md|sdf|css|json|png|jpe?g|gif|svg|webp|avif|ico|woff2?|ttf|otf|mp3|mp4|webm)|[\\w-]+\\.lang\\.json|slidesk\\.toml)$` +
    `|^(templates|themes)/(?!(.*/)?plugins/)(${NAME}/)*${NAME}\\.(sdt|js)$` +
    `|^(themes/${NAME}/)?plugins/(${NAME}/)+(plugin\\.json|${NAME}\\.(js|html))$` +
    `|^(themes/${NAME}/)?components/${NAME}\\.mjs$`,
);
export const MAX_FILES = 300;
export const MAX_BYTES = 50 * 1024 * 1024;

export type Source = {
  forge: Forge;
  host: string;
  /** owner/repo, on GitLab group/…/repo */
  repo: string;
  ref: string;
  /** the talk's folder, or a file of the talk */
  rest: string;
};

/**
 * `<host>/<owner>/<repo>[@ref]/<rest>`, on GitLab `<host>/<group…>/<repo>[@ref]/-/<rest>`
 * (groups nest there, so `-` says where the repository ends).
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
  return { forge, host, repo: [...repoPath, name].join("/"), ref, rest };
};

/** The folders `rest` can be read as, deepest first. */
const folders = (rest: string) => {
  const parts = rest.split("/").filter(Boolean);
  return parts
    .map((_, n) => parts.slice(0, parts.length - n).join("/"))
    .concat("");
};

/**
 * The talk among the files of a repository that `rest` is or is in: the
 * deepest of its folders holding a main.md (or main.sdf), and the paths of
 * its files a talk may hold, relative to it.
 */
export const talkIn = (paths: string[], rest: string) => {
  const all = new Set(paths);
  const dir = folders(rest).find((d) =>
    ["main.md", "main.sdf"].some((main) => all.has(d ? `${d}/${main}` : main)),
  );
  if (dir === undefined) throw new Error(`no main.md in /${rest} nor above it`);
  const prefix = dir ? `${dir}/` : "";
  const files = paths
    .filter((p) => p.startsWith(prefix))
    .map((p) => p.slice(prefix.length))
    .filter((p) => ALLOWED.test(p));
  if (files.length > MAX_FILES) throw new Error(`at most ${MAX_FILES} files`);
  return { dir, files };
};

type Entry = { path: string; type: string; size?: number };

const json = async (url: string) => {
  const res = await fetch(url);
  if (res.status === 403 || res.status === 429)
    throw new Error(
      "the forge limits how often it is read: wait a little and reload",
    );
  if (!res.ok) throw new Error(`repository not found (${res.status})`);
  return res.json();
};

const encodePath = (path: string) =>
  path.split("/").map(encodeURIComponent).join("/");

/** Every file of the repository, with its size when the forge tells it. */
const tree = async ({ forge, host, repo, ref }: Source): Promise<Entry[]> => {
  if (forge === "github") {
    const { tree, truncated } = await json(
      `https://api.github.com/repos/${repo}/git/trees/${ref}?recursive=1`,
    );
    if (truncated) throw new Error("this repository is too big to be read");
    return tree;
  }
  const entries: Entry[] = [];
  for (let page = 1; ; page++) {
    if (forge === "gitlab") {
      const batch: Entry[] = await json(
        `https://${host}/api/v4/projects/${encodeURIComponent(repo)}/repository/tree?recursive=true&per_page=100&page=${page}&ref=${ref}`,
      );
      entries.push(...batch);
      if (batch.length < 100) return entries;
    } else {
      const { tree = [], truncated } = await json(
        `https://${host}/api/v1/repos/${repo}/git/trees/${ref}?recursive=true&per_page=1000&page=${page}`,
      );
      entries.push(...tree);
      if (!truncated || !tree.length) return entries;
    }
  }
};

const rawUrl = ({ forge, host, repo, ref }: Source, path: string) =>
  forge === "github"
    ? `https://raw.githubusercontent.com/${repo}/${ref}/${encodePath(path)}`
    : forge === "gitlab"
      ? `https://${host}/api/v4/projects/${encodeURIComponent(repo)}/repository/files/${encodeURIComponent(path)}/raw?ref=${ref}`
      : `https://${host}/api/v1/repos/${repo}/raw/${encodePath(path)}?ref=${ref}`;

/** The files of the talk of `source`, a few downloads at a time. */
export const talkFiles = async (source: Source) => {
  const entries = (await tree(source)).filter((e) => e.type === "blob");
  const { dir, files } = talkIn(
    entries.map((e) => e.path),
    source.rest,
  );
  const prefix = dir ? `${dir}/` : "";
  const sizes = new Map(entries.map((e) => [e.path, e.size ?? 0]));
  if (
    files.reduce((sum, f) => sum + (sizes.get(prefix + f) ?? 0), 0) > MAX_BYTES
  )
    throw new Error(`at most ${MAX_BYTES >> 20} MB`);
  const out: Record<string, Uint8Array> = {};
  let size = 0;
  const queue = [...files];
  const download = async () => {
    for (let file = queue.shift(); file; file = queue.shift()) {
      const res = await fetch(rawUrl(source, prefix + file));
      if (!res.ok) throw new Error(`${file}: ${res.status}`);
      out[file] = new Uint8Array(await res.arrayBuffer());
      size += out[file].length;
      // GitLab tells no size: checked as the files come
      if (size > MAX_BYTES) throw new Error(`at most ${MAX_BYTES >> 20} MB`);
    }
  };
  await Promise.all(Array.from({ length: 8 }, download));
  return { dir, files: out };
};
