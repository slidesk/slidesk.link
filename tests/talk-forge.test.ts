import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { parse, talkFiles, talkIn } from "../client/src/lib/talk/forge";

describe("parse", () => {
  test("reads owner, repository, ref and the rest", () => {
    expect(parse("github.com/o/r/talks/prez")).toEqual({
      forge: "github",
      host: "github.com",
      repo: "o/r",
      ref: "HEAD",
      rest: "talks/prez",
    });
    expect(parse("codeberg.org/o/r@v2")).toMatchObject({
      forge: "forgejo",
      repo: "o/r",
      ref: "v2",
      rest: "",
    });
  });

  test("on GitLab, groups nest until -", () => {
    expect(parse("gitlab.com/a/b/r/-/prez")).toMatchObject({
      forge: "gitlab",
      repo: "a/b/r",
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

describe("talkIn", () => {
  test("finds the talk a folder or a file is in, the deepest", () => {
    const paths = ["main.md", "prez/main.md", "prez/img/a.png", "README.md"];
    expect(talkIn(paths, "prez/img/a.png")).toEqual({
      dir: "prez",
      files: ["main.md", "img/a.png"],
    });
    expect(talkIn(paths, "").dir).toBe("");
    expect(() => talkIn(["a.md"], "nope")).toThrow("no main.md");
  });

  test("keeps what a talk holds, components and .json included, no other module", () => {
    const { files } = talkIn(
      [
        "main.md",
        "templates/@o__split/split.sdt",
        "templates/@o__split/split.js",
        "themes/t/theme.css",
        "themes/t/components/d.mjs",
        "plugins/@o__p/plugin.json",
        "plugins/@o__p/p.js",
        "plugins/@o__p/foot.html",
        "plugins/@o__p/hook.mjs",
        "plugins/@o__p/other.json",
        "components/c.mjs",
        "components/sub/c.mjs",
        "x.mjs",
        "x.js",
        "package.json",
      ],
      "",
    );
    expect(files.sort()).toEqual([
      "components/c.mjs",
      "main.md",
      "package.json",
      "plugins/@o__p/foot.html",
      "plugins/@o__p/other.json",
      "plugins/@o__p/p.js",
      "plugins/@o__p/plugin.json",
      "templates/@o__split/split.js",
      "templates/@o__split/split.sdt",
      "themes/t/components/d.mjs",
      "themes/t/theme.css",
    ]);
  });
});

describe("talkFiles", () => {
  afterEach(() =>
    (
      globalThis.fetch as unknown as { mockRestore?: () => void }
    ).mockRestore?.(),
  );

  /** Answers `routes` by the start of their URL, and lists the URLs asked. */
  const forge = (routes: Record<string, unknown>) => {
    const asked: string[] = [];
    spyOn(globalThis, "fetch").mockImplementation((async (url: string) => {
      asked.push(url);
      const key = Object.keys(routes).find((k) => url.startsWith(k));
      if (!key) return new Response("", { status: 404 });
      const body = routes[key];
      return typeof body === "string"
        ? new Response(body)
        : Response.json(body);
    }) as unknown as typeof fetch);
    return asked;
  };

  test("GitHub: one tree from the API, the files from raw", async () => {
    const asked = forge({
      "https://api.github.com/repos/o/r/git/trees/HEAD?recursive=1": {
        truncated: false,
        tree: [
          { path: "prez", type: "tree" },
          { path: "prez/main.md", type: "blob", size: 5 },
          { path: "prez/a.css", type: "blob", size: 2 },
          { path: "README.md", type: "blob", size: 1 },
        ],
      },
      "https://raw.githubusercontent.com/o/r/HEAD/prez/main.md": "## hi",
      "https://raw.githubusercontent.com/o/r/HEAD/prez/a.css": "a{}",
    });
    const talk = await talkFiles(parse("github.com/o/r/prez") as never);
    expect(talk.dir).toBe("prez");
    expect(new TextDecoder().decode(talk.files["main.md"])).toBe("## hi");
    expect(Object.keys(talk.files).sort()).toEqual(["a.css", "main.md"]);
    expect(asked.filter((u) => u.includes("api.github.com"))).toHaveLength(1);
  });

  test("GitLab: the tree page after page, the files from the API", async () => {
    const page1 = Array.from({ length: 100 }, (_, i) => ({
      path: `other/${i}.txt`,
      type: "blob",
    }));
    forge({
      "https://gitlab.com/api/v4/projects/a%2Fr/repository/tree?recursive=true&per_page=100&page=1&ref=HEAD":
        page1,
      "https://gitlab.com/api/v4/projects/a%2Fr/repository/tree?recursive=true&per_page=100&page=2&ref=HEAD":
        [{ path: "main.md", type: "blob" }],
      "https://gitlab.com/api/v4/projects/a%2Fr/repository/files/main.md/raw?ref=HEAD":
        "## gl",
    });
    const talk = await talkFiles(parse("gitlab.com/a/r") as never);
    expect(new TextDecoder().decode(talk.files["main.md"])).toBe("## gl");
  });

  test("Codeberg: the tree while truncated, the files from the API", async () => {
    forge({
      "https://codeberg.org/api/v1/repos/o/r/git/trees/v1?recursive=true&per_page=1000&page=1":
        { truncated: true, tree: [{ path: "main.md", type: "blob", size: 4 }] },
      "https://codeberg.org/api/v1/repos/o/r/git/trees/v1?recursive=true&per_page=1000&page=2":
        { truncated: false, tree: [{ path: "x.png", type: "blob", size: 1 }] },
      "https://codeberg.org/api/v1/repos/o/r/raw/main.md?ref=v1": "## cb",
      "https://codeberg.org/api/v1/repos/o/r/raw/x.png?ref=v1": "p",
    });
    const talk = await talkFiles(parse("codeberg.org/o/r@v1") as never);
    expect(Object.keys(talk.files).sort()).toEqual(["main.md", "x.png"]);
  });

  test("says when the repository is missing, too big or rate limited", async () => {
    forge({});
    expect(talkFiles(parse("github.com/o/nope") as never)).rejects.toThrow(
      "repository not found (404)",
    );
    (globalThis.fetch as unknown as { mockRestore: () => void }).mockRestore();
    forge({
      "https://api.github.com/": {
        truncated: false,
        tree: [{ path: "main.md", type: "blob", size: 60 * 1024 * 1024 }],
      },
    });
    expect(talkFiles(parse("github.com/o/r") as never)).rejects.toThrow(
      "at most 50 MB",
    );
    (globalThis.fetch as unknown as { mockRestore: () => void }).mockRestore();
    spyOn(globalThis, "fetch").mockImplementation(
      (async () =>
        new Response("", { status: 403 })) as unknown as typeof fetch,
    );
    expect(talkFiles(parse("github.com/o/r") as never)).rejects.toThrow(
      "limits how often",
    );
  });
});
