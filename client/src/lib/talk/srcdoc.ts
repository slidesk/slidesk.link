// A talk built in the browser has no server to serve its files: its page is
// made whole, for the srcdoc of a sandboxed iframe. Its stylesheets and scripts
// are written in it, its pictures, fonts and media become data: URLs.
// ponytail: what a script fetches itself (a plugin reading a .json) and the
// speaker view (notes.html, opened by the talk) are not there; a service
// worker cannot serve a sandboxed frame, a server would have to

const TYPES: Record<string, string> = {
  css: "text/css",
  js: "text/javascript",
  mjs: "text/javascript",
  json: "application/json",
  html: "text/html",
  svg: "image/svg+xml",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  avif: "image/avif",
  ico: "image/x-icon",
  woff: "font/woff",
  woff2: "font/woff2",
  ttf: "font/ttf",
  otf: "font/otf",
  mp3: "audio/mpeg",
  mp4: "video/mp4",
  webm: "video/webm",
};

const decoder = new TextDecoder();
const BASE = "https://talk.invalid/";

/** The path of the talk `ref` names, from the file `from`; undefined outside of it. */
const resolve = (ref: string, from: string) => {
  if (/^(data:|blob:|#|[a-z][\w+.-]*:)/i.test(ref)) return undefined;
  try {
    const url = new URL(ref, BASE + from);
    return url.origin === new URL(BASE).origin
      ? decodeURIComponent(url.pathname.slice(1))
      : undefined;
  } catch {
    return undefined;
  }
};

const base64 = (bytes: Uint8Array) => {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000)
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
};

export const dataUrl = (path: string, bytes: Uint8Array) =>
  `data:${TYPES[path.split(".").pop()?.toLowerCase() ?? ""] ?? "application/octet-stream"};base64,${base64(bytes)}`;

/** The url() of a stylesheet at `from`, as data: URLs. */
const inlineCss = (
  css: string,
  from: string,
  files: Record<string, Uint8Array>,
) =>
  css.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (whole, _q, ref: string) => {
    const path = resolve(ref.trim(), from);
    return path && files[path] ? `url("${dataUrl(path, files[path])}")` : whole;
  });

// an attribute of a tag, quoted or not, as minified HTML has them
const ATTR = (name: string) =>
  new RegExp(`(\\s${name}=)("([^"]*)"|'([^']*)'|([^\\s>"']+))`, "i");
const value = (m: RegExpMatchArray) => m[3] ?? m[4] ?? m[5] ?? "";

/**
 * The page of a talk with everything it needs in it, at slide `slide` when
 * given (the slides read it in the #fragment).
 */
export const srcdoc = (files: Record<string, Uint8Array>, slide?: number) => {
  const page = "index.html";
  let html = decoder.decode(files[page] ?? new Uint8Array());
  // stylesheets: written in the page
  html = html.replace(/<link\b[^>]*>/gi, (tag) => {
    const rel = tag.match(ATTR("rel"));
    const href = tag.match(ATTR("href"));
    const path = href && resolve(value(href), page);
    if (!path || !files[path]) return tag;
    if (rel && /stylesheet/i.test(value(rel)))
      return `<style>${inlineCss(decoder.decode(files[path]), path, files)}</style>`;
    // a manifest is fetched by the browser, which cannot: left out
    if (rel && /manifest/i.test(value(rel))) return "";
    return tag.replace(
      ATTR("href"),
      (_, a) => `${a}"${dataUrl(path, files[path])}"`,
    );
  });
  // scripts: written in the page, a </script> in them kept from closing it
  html = html.replace(/<script\b([^>]*)><\/script>/gi, (tag, attrs: string) => {
    const src = attrs.match(ATTR("src"));
    const path = src && resolve(value(src), page);
    if (!path || !files[path]) return tag;
    const code = decoder
      .decode(files[path])
      .replace(/<\/script/gi, "<\\/script");
    return `<script${attrs.replace(ATTR("src"), "")}>${code}</script>`;
  });
  // pictures, media, fonts: in src, data-src (the lazy images of slidesk), poster
  html = html.replace(
    /(\s(?:src|data-src|poster)=)("([^"]*)"|'([^']*)'|([^\s>"']+))/gi,
    (whole, attr: string, _v, d, s, u) => {
      const path = resolve(d ?? s ?? u ?? "", page);
      return path && files[path]
        ? `${attr}"${dataUrl(path, files[path])}"`
        : whole;
    },
  );
  // url() in the style attributes and <style> of the slides
  html = inlineCss(html, page, files);
  return slide === undefined
    ? html
    : html.replace(
        /<head>/i,
        `<head><script>location.hash=${JSON.stringify(String(slide))}</script>`,
      );
};
