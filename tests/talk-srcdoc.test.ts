import { describe, expect, test } from "bun:test";
import { dataUrl, srcdoc } from "../client/src/lib/talk/srcdoc";

const enc = new TextEncoder();
const files = (entries: Record<string, string>) =>
  Object.fromEntries(
    Object.entries(entries).map(([k, v]) => [k, enc.encode(v)]),
  );

describe("srcdoc", () => {
  test("writes the stylesheets and scripts of the page in it", () => {
    const page = srcdoc(
      files({
        "index.html":
          '<head><link rel=stylesheet href=slidesk.css><link rel="stylesheet" href="themes/t/t.css"></head><body><script src=slidesk.js></script><script type=module src="plugins/p/p.js"></script></body>',
        "slidesk.css": ".a{color:red}",
        "themes/t/t.css": ".b{background:url(bg.png)}",
        "themes/t/bg.png": "PNG",
        "slidesk.js": "let s = '</script>';",
        "plugins/p/p.js": "export {}",
      }),
    );
    expect(page).toContain("<style>.a{color:red}</style>");
    // url() of a stylesheet: from its own folder
    expect(page).toContain(`url("${dataUrl("x.png", enc.encode("PNG"))}")`);
    expect(page).toContain("<script>let s = '<\\/script>';</script>");
    expect(page).toContain("<script type=module>export {}</script>");
    expect(page).not.toContain("src=slidesk.js");
  });

  test("makes the pictures data: URLs, the lazy ones of slidesk too", () => {
    const page = srcdoc(
      files({
        "index.html":
          '<img data-src=img/a.png alt=a><img src="img/b.svg"><video poster=p.webp src=v.mp4></video><img src=https://x.y/z.png><img src=missing.png>',
        "img/a.png": "A",
        "img/b.svg": "<svg/>",
        "p.webp": "W",
        "v.mp4": "V",
      }),
    );
    expect(page).toContain(`data-src="data:image/png;base64,${btoa("A")}"`);
    expect(page).toContain(`src="data:image/svg+xml;base64,${btoa("<svg/>")}"`);
    expect(page).toContain(`poster="data:image/webp;base64,${btoa("W")}"`);
    expect(page).toContain(`src="data:video/mp4;base64,${btoa("V")}"`);
    // what is not a file of the talk is left as written
    expect(page).toContain("src=https://x.y/z.png");
    expect(page).toContain("src=missing.png");
  });

  test("leaves out the manifest, keeps the favicon, opens at a slide", () => {
    const page = srcdoc(
      files({
        "index.html":
          "<head><link rel=manifest href=manifest.json><link rel=icon href=favicon.svg></head>",
        "manifest.json": "{}",
        "favicon.svg": "<svg/>",
      }),
      3,
    );
    expect(page).not.toContain("manifest");
    expect(page).toContain('href="data:image/svg+xml;base64,');
    expect(page).toContain('<head><script>location.hash="3"</script>');
  });

  test("takes a talk too big for one call of String.fromCharCode", () => {
    const big = "x".repeat(300_000);
    expect(
      srcdoc(files({ "index.html": "<img src=a.png>", "a.png": big })),
    ).toContain(btoa(big));
  });
});
