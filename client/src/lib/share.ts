// A talk shared as a link: its markdown, deflated then base64url, in the
// #fragment, which the browser never sends to the server.

const toBase64Url = (bytes: Uint8Array) => {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary)
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
};

const fromBase64Url = (text: string) => {
  const binary = atob(text.replaceAll("-", "+").replaceAll("_", "/"));
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
};

const through = async (
  bytes: Uint8Array,
  stream: CompressionStream | DecompressionStream,
) =>
  new Uint8Array(
    await new Response(
      new Blob([bytes]).stream().pipeThrough(stream),
    ).arrayBuffer(),
  );

export const encodeTalk = async (markdown: string) =>
  toBase64Url(
    await through(
      new TextEncoder().encode(markdown),
      new CompressionStream("deflate-raw"),
    ),
  );

/** The markdown of a shared link, or undefined when it cannot be read. */
export const decodeTalk = async (encoded: string) => {
  try {
    return new TextDecoder().decode(
      await through(
        fromBase64Url(encoded),
        new DecompressionStream("deflate-raw"),
      ),
    );
  } catch {
    return undefined;
  }
};

export type TalkFiles = Record<string, string>;

/**
 * The #fragment of a talk: `md=` for its main.md alone, as the first links
 * were, else `files=` for all of its files.
 */
export const fragmentOf = async (files: TalkFiles) => {
  const names = Object.keys(files);
  return names.length === 1 && names[0] === "main.md"
    ? `md=${await encodeTalk(files["main.md"])}`
    : `files=${await encodeTalk(JSON.stringify(files))}`;
};

/** The files of a talk shared in a #fragment, or undefined when there is none. */
export const talkOf = async (fragment: string) => {
  const params = new URLSearchParams(fragment.replace(/^#/, ""));
  const md = params.get("md");
  if (md) {
    const markdown = await decodeTalk(md);
    return markdown === undefined ? undefined : { "main.md": markdown };
  }
  const encoded = params.get("files");
  const json = encoded ? await decodeTalk(encoded) : undefined;
  try {
    const files: unknown = json ? JSON.parse(json) : undefined;
    // a link written by hand: only names and texts, with a main.md
    if (
      files &&
      typeof files === "object" &&
      Object.values(files).every((v) => typeof v === "string") &&
      typeof (files as TalkFiles)["main.md"] === "string"
    )
      return files as TalkFiles;
  } catch {}
  return undefined;
};
