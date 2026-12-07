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
