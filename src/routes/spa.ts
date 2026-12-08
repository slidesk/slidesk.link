import { Elysia } from "elysia";
import { ogPng, talkOgSvg } from "../services/og-image";

// Serves the built React SPA shell. Only an EXPLICIT, finite list of app routes
// is registered here so it can never shadow the API / file / SEO routes.
export const shell = () =>
  new Response(Bun.file(`${process.cwd()}/dist-client/index.html`), {
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });

const spa = new Elysia()
  .get("/", shell)
  .get("/mentions", shell)
  .get("/components", shell)
  .get("/components/", shell)
  .get("/plugins", shell)
  .get("/plugins/", shell)
  .get("/templates", shell)
  .get("/templates/", shell)
  .get("/themes", shell)
  .get("/themes/", shell)
  .get("/search", shell)
  .get("/search/", shell)
  .get("/playground", shell)
  .get("/playground/", shell)
  // a talk of a public repository: read and built by the browser
  .get("/render/*", shell)
  .get("/users", shell)
  .get("/users/", shell)
  // the link preview of the site, the playground included
  .get("/og.png", () =>
    ogPng(talkOgSvg("Your slides, written in Markdown", "slidesk.link")),
  );
// NOTE: GET /profile is served by the profile module itself (it owns the
// /profile prefix, which would otherwise shadow a shell route here).

export default spa;
