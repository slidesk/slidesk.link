import { describe, expect, test } from "bun:test";
import {
  decodeTalk,
  encodeTalk,
  fragmentOf,
  talkOf,
} from "../client/src/lib/share";

describe("shared talk links", () => {
  test("give back the markdown they were made from", async () => {
    const markdown = "# Talk\n\n## Héllo 👋\n\n`$e^{i\\pi}$` /* notes */";
    const encoded = await encodeTalk(markdown);
    expect(encoded).toMatch(/^[\w-]+$/);
    expect(await decodeTalk(encoded)).toBe(markdown);
  });

  test("are shorter than the markdown of a real talk", async () => {
    const markdown = "## Slide\n\nSome text on a slide.\n\n".repeat(30);
    expect((await encodeTalk(markdown)).length).toBeLessThan(
      markdown.length / 4,
    );
  });

  test("read a broken link as nothing", async () => {
    expect(await decodeTalk("not-a-talk!")).toBeUndefined();
  });
});

describe("shared talks of several files", () => {
  test("a main.md alone keeps the md= links", async () => {
    const fragment = await fragmentOf({ "main.md": "## a" });
    expect(fragment).toStartWith("md=");
    expect(await talkOf(`#${fragment}`)).toEqual({ "main.md": "## a" });
  });

  test("give back all their files", async () => {
    const files = {
      "main.md": "## a\n\n!up(x)",
      "components/up.mjs": "export default (d) => d",
      "themes/t/theme.css": ".a { color: red }",
    };
    const fragment = await fragmentOf(files);
    expect(fragment).toStartWith("files=");
    expect(await talkOf(fragment)).toEqual(files);
  });

  test("read a link without a talk as nothing", async () => {
    expect(await talkOf("")).toBeUndefined();
    expect(await talkOf("files=broken")).toBeUndefined();
    const noMain = await fragmentOf({ "a.md": "x", "b.md": "y" });
    expect(await talkOf(noMain)).toBeUndefined();
    const notText = `files=${await encodeTalk('{"main.md": 1}')}`;
    expect(await talkOf(notText)).toBeUndefined();
  });
});
