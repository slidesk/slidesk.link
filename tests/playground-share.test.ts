import { describe, expect, test } from "bun:test";
import { decodeTalk, encodeTalk } from "../client/src/lib/share";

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
