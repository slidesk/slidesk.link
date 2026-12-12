import Elysia from "elysia";
import { HOST } from "../services/env";
import { escapeXml, ogPng, talkOgSvg } from "../services/og-image";
import { APP_DIR, isValidUuid, safeJoin } from "../services/paths";

const talkDir = (uuid: string) =>
  `${APP_DIR}/presentations/${uuid}/__SLIDESKLINK__`;

/** The <title> of a saved talk, which is its first slide's title. */
export const talkTitle = (html: string) =>
  (html.match(/<title>([^<]*)<\/title>/)?.[1] ?? "")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([\da-f]+);/gi, (_, n) =>
      String.fromCodePoint(parseInt(n, 16)),
    )
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .trim() || "A SliDesk presentation";

const MATOMO = `<script>var _paq=window._paq=window._paq||[];_paq.push(['trackPageView']);_paq.push(['enableLinkTracking']);(function(){var u="//matomo.gouz.dev/";_paq.push(['setTrackerUrl',u+'matomo.php']);_paq.push(['setSiteId','9']);var d=document,g=d.createElement('script');g.async=true;g.src=u+'matomo.js';d.head.appendChild(g);})();</script>`;

const BADGE = `<a href="${HOST}" target="_blank" rel="noopener" style="position:fixed;right:8px;bottom:6px;z-index:2147483647;font:12px/1.4 system-ui,sans-serif;color:#fff;background:#0f0f1acc;padding:2px 8px;border-radius:9px;text-decoration:none;opacity:.45" onmouseover="this.style.opacity=1" onmouseout="this.style.opacity=.45">Presented with SliDesk</a>`;

/** Link previews (Open Graph), Matomo and a small "Presented with SliDesk" link. */
export const decorate = (html: string, uuid: string) => {
  const title = escapeXml(talkTitle(html));
  const url = `${HOST}/s/${uuid}/`;
  const meta = `<meta property="og:type" content="website"><meta property="og:title" content="${title}"><meta property="og:url" content="${url}"><meta property="og:image" content="${HOST}/s/${uuid}/__og.png"><meta property="og:site_name" content="SliDesk.link"><meta name="twitter:card" content="summary_large_image">${MATOMO}`;
  const head = html.includes("</head>")
    ? html.replace("</head>", `${meta}</head>`)
    : meta + html;
  const end = head.lastIndexOf("</body>");
  return end < 0 ? head + BADGE : head.slice(0, end) + BADGE + head.slice(end);
};

const hosted = new Elysia({ prefix: "/s" })
  .get("/:uuid", async ({ params: { uuid } }) => {
    if (!isValidUuid(uuid)) return new Response("", { status: 404 });
    const fichier = Bun.file(`${talkDir(uuid)}/index.html`);
    if (await fichier.exists())
      return new Response(decorate(await fichier.text(), uuid), {
        headers: { "Content-Type": "text/html" },
      });
    return new Response("", { status: 404 });
  })
  .get("/:uuid/__og.png", async ({ params: { uuid } }) => {
    if (!isValidUuid(uuid)) return new Response("", { status: 404 });
    const fichier = Bun.file(`${talkDir(uuid)}/index.html`);
    if (!(await fichier.exists())) return new Response("", { status: 404 });
    return ogPng(talkOgSvg(talkTitle(await fichier.text())));
  })
  .get("/:uuid/*", async ({ params }) => {
    const { uuid } = params;
    const file = params["*"];
    if (!isValidUuid(uuid)) return new Response("", { status: 404 });
    const path = safeJoin(talkDir(uuid), file);
    if (!path) return new Response("", { status: 403 });
    const fichier = Bun.file(path);
    if (await fichier.exists())
      return new Response(await fichier.bytes(), {
        headers: { "Content-Type": fichier.type },
      });
    return new Response("", { status: 404 });
  });

export default hosted;
