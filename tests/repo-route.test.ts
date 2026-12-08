import { afterEach, describe, expect, spyOn, test } from "bun:test";
import repo, { parse, talkFiles } from "../src/routes/repo";

const gz = async (files: Record<string, string>) =>
  new Blob([await new Bun.Archive(files, { compress: "gzip" }).bytes()]);

const get = (path: string, from = "10.1.0.1") =>
  repo.handle(
    new Request(`http://localhost${path}`, {
      headers: { "x-forwarded-for": from },
    }),
  );

describe("parse", () => {
  test("reads owner, repository, ref and folder", () => {
    expect(parse("github.com/o/r/talks/prez")).toEqual({
      archive: "https://github.com/o/r/archive/HEAD.tar.gz",
      dir: "talks/prez",
    });
    expect(parse("codeberg.org/o/r@v2")).toEqual({
      archive: "https://codeberg.org/o/r/archive/v2.tar.gz",
      dir: "",
    });
  });

  test("on GitLab, groups nest until -", () => {
    expect(parse("gitlab.com/a/b/r/-/prez")).toEqual({
      archive:
        "https://gitlab.com/a/b/r/-/archive/HEAD/r-HEAD.tar.gz?path=prez",
      dir: "prez",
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
    const files = await talkFiles(
      await gz({
        "r-sha/README.md": "x",
        "r-sha/prez/main.md": "## hi",
        "r-sha/prez/img/a.png": "png",
        "r-sha/prez/plugins/p/plugin.json": "{}",
        "r-sha/prez/components/c.mjs": "x",
      }),
      "prez",
    );
    expect(Object.keys(files).sort()).toEqual(["img/a.png", "main.md"]);
  });

  test("says when the folder holds no talk", async () => {
    expect(talkFiles(await gz({ "r/a.md": "x" }), "nope")).rejects.toThrow(
      "no talk",
    );
  });
});

describe("GET /render/*", () => {
  afterEach(() =>
    (
      globalThis.fetch as unknown as { mockRestore?: () => void }
    ).mockRestore?.(),
  );

  test("renders a talk of a repository and sends to its preview", async () => {
    const fetched: string[] = [];
    spyOn(globalThis, "fetch").mockImplementation((async (u: string) => {
      fetched.push(u);
      return new Response(await gz({ "r-sha/prez/main.md": "## From git" }));
    }) as typeof fetch);
    const res = await get("/render/github.com/o/r/prez");
    expect(res.status).toBe(302);
    expect(fetched).toEqual(["https://github.com/o/r/archive/HEAD.tar.gz"]);
    expect(res.headers.get("location")).toMatch(/^\/preview\/[\w-]+\/$/);
    // a second visit is the same preview, without fetching again
    const again = await get("/render/github.com/o/r/prez");
    expect(again.headers.get("location")).toBe(res.headers.get("location"));
    expect(fetched.length).toBe(1);
  });

  test("is a 404 for an unknown forge or repository", async () => {
    expect((await get("/render/example.com/o/r")).status).toBe(404);
    spyOn(globalThis, "fetch").mockImplementation(
      (async () =>
        new Response("", { status: 404 })) as unknown as typeof fetch,
    );
    expect((await get("/render/github.com/o/missing")).status).toBe(404);
  });
});
