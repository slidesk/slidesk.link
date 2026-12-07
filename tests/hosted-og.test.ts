import { afterAll, describe, expect, test } from "bun:test";
import { rm } from "node:fs/promises";
import hosted, { decorate, talkTitle } from "../src/routes/hosted";
import { APP_DIR } from "../src/services/paths";

const uuid = Bun.randomUUIDv7();
const html =
  "<!doctype html><html><head><title>Tom &amp; Jerry&#39;s &quot;talk&quot;</title></head><body class=sd-app><main></main></body></html>";
await Bun.write(
  `${APP_DIR}/presentations/${uuid}/__SLIDESKLINK__/index.html`,
  html,
);
afterAll(() =>
  rm(`${APP_DIR}/presentations/${uuid}`, { recursive: true, force: true }),
);

describe("hosted talk previews", () => {
  test("reads the title of the talk", () => {
    expect(talkTitle(html)).toBe(`Tom & Jerry's "talk"`);
    expect(talkTitle("<html></html>")).toBe("A SliDesk presentation");
  });

  test("adds escaped Open Graph tags and the badge", () => {
    const page = decorate(html, uuid);
    expect(page).toContain(
      'og:title" content="Tom &amp; Jerry&#39;s &quot;talk&quot;">',
    );
    expect(page).toContain(`/s/${uuid}/__og.png"`);
    expect(page).toMatch(/Presented with SliDesk<\/a><\/body><\/html>$/);
  });

  test("serves the page decorated, and its preview image", async () => {
    const page = await hosted.handle(new Request(`http://localhost/s/${uuid}`));
    expect(await page.text()).toContain("og:image");
    const og = await hosted.handle(
      new Request(`http://localhost/s/${uuid}/__og.png`),
    );
    expect(og.headers.get("content-type")).toBe("image/png");
    expect((await og.bytes()).slice(1, 4)).toEqual(
      new TextEncoder().encode("PNG"),
    );
  });
});
