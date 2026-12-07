import Elysia from "elysia";

// curl -fsSL https://slidesk.link/install.sh | sh
// public/ is read from the working directory, like the static plugin: the
// server runs bundled in dist-server/ with public/ beside it
const install = new Elysia().get(
  "/install.sh",
  () =>
    new Response(Bun.file("public/install.sh"), {
      headers: {
        "Content-Type": "text/x-shellscript; charset=utf-8",
        "Cache-Control": "public, max-age=300",
      },
    }),
);

export default install;
