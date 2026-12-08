import { afterEach, describe, expect, spyOn, test } from "bun:test";
import repo, { parse, talkFiles } from "../src/routes/repo";

const gz = async (files: Record<string, string>) =>
  new Blob([await new Bun.Archive(files, { compress: "gzip" }).bytes()]);

let ip = 0;
// each test its own address, so the rate limit of one does not reach another
const get = (path: string) =>
  repo.handle(
    new Request(`http://localhost${path}`, {
      headers: { "x-forwarded-for": `10.1.0.${++ip}` },
    }),
  );

/** Serves `files` as every archive, and lists the URLs fetched. */
const forge = (files: Record<string, string>) => {
  const fetched: string[] = [];
  spyOn(globalThis, "fetch").mockImplementation((async (u: string) => {
    fetched.push(u);
    return new Response(await gz(files));
  }) as unknown as typeof fetch);
  return fetched;
};

describe("parse", () => {
  test("reads owner, repository, ref and the rest", () => {
    expect(parse("github.com/o/r/talks/prez")).toEqual({
      archive: "https://github.com/o/r/archive/HEAD.tar.gz",
      rest: "talks/prez",
    });
    expect(parse("codeberg.org/o/r@v2")).toEqual({
      archive: "https://codeberg.org/o/r/archive/v2.tar.gz",
      rest: "",
    });
  });

  test("on GitLab, groups nest until -", () => {
    expect(parse("gitlab.com/a/b/r/-/prez")).toEqual({
      archive: "https://gitlab.com/a/b/r/-/archive/HEAD/r-HEAD.tar.gz",
      rest: "prez",
    });
  });

  test("refuses other hosts and paths leaving the repository", () => {
    expect(parse("localhost/o/r")).toBeUndefined();
    expect(parse("169.254.169.254/o/r")).toBeUndefined();
    expect(parse("github.com/o")).toBeUndefined();
    expect(parse("github.com/o/r/../x")).toBeUndefined();
    expect(parse("github.com/o/r@a?b")).toBeUndefined();
  });
});

describe("talkFiles", () => {
  test("keeps the talk of the folder, without the forge's top folder", async () => {
    const talk = await talkFiles(
      await gz({
        "r-sha/README.md": "x",
        "r-sha/prez/main.md": "## hi",
        "r-sha/prez/img/a.png": "png",
        "r-sha/prez/plugins/p/plugin.json": "{}",
        "r-sha/prez/components/c.mjs": "x",
      }),
      "prez",
    );
    expect(talk.dir).toBe("prez");
    expect(talk.file).toBe("");
    expect(Object.keys(talk.files).sort()).toEqual([
      "components/c.mjs",
      "img/a.png",
      "main.md",
      "plugins/p/plugin.json",
    ]);
  });

  test("keeps templates, themes, plugins and components, no other module", async () => {
    const talk = await talkFiles(
      await gz({
        "r/main.md": "## hi",
        "r/templates/@o__split/split.sdt": "<sd-left />",
        "r/templates/@o__split/split.css": "",
        "r/templates/@o__split/split.js": "",
        "r/themes/t/theme.css": "",
        "r/themes/t/plugins/p/p.js": "",
        "r/plugins/@o__p/p.js": "",
        "r/plugins/@o__p/plugin.json": "{}",
        "r/plugins/@o__p/foot.html": "",
        "r/plugins/@o__p/other.json": "{}",
        "r/plugins/@o__p/hook.mjs": "",
        "r/components/c.mjs": "",
        "r/components/sub/c.mjs": "",
        "r/themes/t/components/d.mjs": "",
        "r/x.mjs": "",
        "r/x.js": "",
      }),
      "",
    );
    expect(Object.keys(talk.files).sort()).toEqual([
      "components/c.mjs",
      "main.md",
      "plugins/@o__p/foot.html",
      "plugins/@o__p/p.js",
      "plugins/@o__p/plugin.json",
      "templates/@o__split/split.css",
      "templates/@o__split/split.js",
      "templates/@o__split/split.sdt",
      "themes/t/components/d.mjs",
      "themes/t/plugins/p/p.js",
      "themes/t/theme.css",
    ]);
  });

  test("finds the talk a file is in", async () => {
    const talk = await talkFiles(
      await gz({ "r/main.md": "## root", "r/prez/main.md": "## hi" }),
      "prez/img/a.png",
    );
    expect(talk).toMatchObject({ dir: "prez", file: "img/a.png" });
  });

  test("says when there is no talk", async () => {
    expect(talkFiles(await gz({ "r/a.md": "x" }), "nope")).rejects.toThrow(
      "no main.md",
    );
  });
});

describe("GET /render/*", () => {
  afterEach(() =>
    (
      globalThis.fetch as unknown as { mockRestore?: () => void }
    ).mockRestore?.(),
  );

  test("serves the talk itself, sandboxed, and builds it once", async () => {
    const fetched = forge({
      "r-sha/prez/main.md": "## From git",
      "r-sha/prez/a.png": "png",
    });
    const page = await get("/render/github.com/o/r/prez/");
    expect(page.status).toBe(200);
    expect(page.headers.get("content-security-policy")).toContain("sandbox");
    expect(await page.text()).toContain("From git");
    expect(fetched).toEqual(["https://github.com/o/r/archive/HEAD.tar.gz"]);

    const css = await get("/render/github.com/o/r/prez/slidesk.css");
    expect(css.headers.get("content-type")).toContain("text/css");
    expect((await get("/render/github.com/o/r/prez/a.png")).status).toBe(200);
    expect((await get("/render/github.com/o/r/prez/nope.png")).status).toBe(
      404,
    );
    expect(fetched.length).toBe(1);
  });

  test("builds the talk with its plugins", async () => {
    forge({
      "r/main.md": "## hi",
      "r/plugins/p/plugin.json": JSON.stringify({
        addScripts: ["plugins/p/p.js"],
        addHTMLFromFiles: ["plugins/p/foot.html"],
      }),
      "r/plugins/p/p.js": "console.log('p')",
      "r/plugins/p/foot.html": "<footer>from plugin</footer>",
    });
    const page = await (await get("/render/github.com/o/plug/")).text();
    expect(page).toContain("plugins/p/p.js");
    expect(page).toContain("from plugin");
    expect((await get("/render/github.com/o/plug/plugins/p/p.js")).status).toBe(
      200,
    );
  });

  test("runs the components of the talk, away from the machine", async () => {
    forge({
      "r/main.md": "## hi\n\n!up(shout)",
      "r/components/up.mjs":
        "export default (d) => d.replace(/!up\\(([^)]*)\\)/, (_, t) => t.toUpperCase() + typeof process)",
    });
    const page = await (await get("/render/github.com/o/comp/")).text();
    expect(page).toContain("SHOUTundefined");
  });

  test("adds the trailing slash the relative URLs need", async () => {
    const fetched = forge({
      "r-sha/main.md": "## $$hi$$",
      "r-sha/en.lang.json":
        '{ "default": true, "translations": { "hi": "Hi" } }',
      "r-sha/fr.lang.json": '{ "translations": { "hi": "Salut" } }',
    });
    const res = await get("/render/codeberg.org/o/slash?lang=fr");
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe(
      "/render/codeberg.org/o/slash/?lang=fr",
    );
    // the build is kept, in its language, for the redirected request
    const page = await get("/render/codeberg.org/o/slash/?lang=fr");
    expect(await page.text()).toContain("Salut");
    expect(fetched.length).toBe(1);
  });

  test("?fresh builds the latest commit, whose files are then served", async () => {
    forge({ "r-sha/main.md": "## One", "r-sha/a.svg": "<svg>1</svg>" });
    expect(await (await get("/render/github.com/o/fresh/")).text()).toContain(
      "One",
    );
    const fetched = forge({
      "r-sha/main.md": "## Two",
      "r-sha/a.svg": "<svg>2</svg>",
    });
    // kept: the same build, until asked for a fresh one
    expect(await (await get("/render/github.com/o/fresh/")).text()).toContain(
      "One",
    );
    expect(fetched.length).toBe(0);
    const res = await get("/render/github.com/o/fresh?fresh");
    expect(res.headers.get("location")).toBe("/render/github.com/o/fresh/");
    expect(await (await get("/render/github.com/o/fresh/")).text()).toContain(
      "Two",
    );
    expect(await (await get("/render/github.com/o/fresh/a.svg")).text()).toBe(
      "<svg>2</svg>",
    );
    expect(fetched.length).toBe(1);
  });

  test("is a 404 for an unknown forge or repository", async () => {
    expect((await get("/render/example.com/o/r")).status).toBe(404);
    spyOn(globalThis, "fetch").mockImplementation(
      (async () =>
        new Response("", { status: 404 })) as unknown as typeof fetch,
    );
    expect((await get("/render/github.com/o/missing/")).status).toBe(404);
  });
});
