import { describe, expect, test } from "bun:test";
import playground from "../src/routes/playground";

let ip = 0;
// each test its own address, so the rate limit of one does not reach another
const post = (body: unknown, from = `10.0.0.${++ip}`) =>
  playground.handle(
    new Request("http://localhost/api/playground/render", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": from },
      body: JSON.stringify(body),
    }),
  );

const get = (path: string) =>
  playground.handle(new Request(`http://localhost${path}`));

describe("POST /api/playground/render", () => {
  test("renders a talk and serves it sandboxed at its preview URL", async () => {
    const res = await post({ files: { "main.md": "## Hello playground" } });
    expect(res.status).toBe(200);
    const { id, url } = await res.json();
    expect(url).toBe(`/preview/${id}/`);

    const page = await get(url);
    expect(page.status).toBe(200);
    expect(page.headers.get("content-type")).toContain("text/html");
    expect(page.headers.get("content-security-policy")).toContain("sandbox");
    expect(await page.text()).toContain("Hello playground");

    const css = await get(`${url}slidesk.css`);
    expect(css.headers.get("content-type")).toContain("text/css");
    expect(css.headers.get("content-security-policy")).toContain("sandbox");
  });

  test("renders the language asked for", async () => {
    const res = await post({
      files: {
        "main.md": "## $$hi$$",
        "en.lang.json": '{ "default": true, "translations": { "hi": "Hi" } }',
        "fr.lang.json": '{ "translations": { "hi": "Salut" } }',
      },
      lang: "fr",
    });
    const { url } = await res.json();
    expect(await (await get(url)).text()).toContain("Salut");
  });

  test("refuses plugins and components", async () => {
    for (const name of ["plugins/x/plugin.json", "components/x.mjs"]) {
      const res = await post({ files: { "main.md": "## a", [name]: "{}" } });
      expect(res.status).toBe(400);
      expect((await res.json()).error).toContain(name);
    }
  });

  test("refuses a path leaving the talk", async () => {
    const res = await post({ files: { "main.md": "## a", "../x.md": "b" } });
    expect(res.status).toBe(400);
  });

  test("refuses a talk too large", async () => {
    const res = await post({
      files: { "main.md": `## a\n\n${"x".repeat(300 * 1024)}` },
    });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain("KB");
  });

  test("says why a talk cannot be built", async () => {
    const res = await post({ files: { "main.md": "## a\n\n!include(nope)" } });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain("nope not found");
  });

  test("limits the renders of one address", async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 31; i += 1)
      statuses.push((await post({ files: {} }, "10.9.9.9")).status);
    expect(statuses.slice(0, 30).every((s) => s === 400)).toBe(true);
    expect(statuses[30]).toBe(429);
  });
});

describe("GET /preview/:id", () => {
  test("is a 404 for an unknown or invalid preview", async () => {
    expect((await get("/preview/not-a-uuid/")).status).toBe(404);
    expect(
      (await get("/preview/0190a8a0-0000-7000-8000-000000000000/")).status,
    ).toBe(404);
  });

  test("adds the trailing slash the relative URLs need", async () => {
    const res = await get("/preview/abc");
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/preview/abc/");
  });
});
