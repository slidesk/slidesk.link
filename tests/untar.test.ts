import { afterAll, describe, expect, test } from "bun:test";
import { mkdtemp, readdir, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { untar } from "../src/services/untar";

const root = await mkdtemp(join(tmpdir(), "untar-"));
afterAll(() => rm(root, { recursive: true, force: true }));

const gz = async (files: Record<string, string>) =>
  new Blob([await new Bun.Archive(files, { compress: "gzip" }).bytes()]);

describe("untar", () => {
  test("writes the files of a gzipped tarball", async () => {
    const dir = join(root, "ok");
    await untar(await gz({ "__SLIDESKLINK__/index.html": "<h1>hi</h1>" }), dir);
    expect(await Bun.file(join(dir, "__SLIDESKLINK__/index.html")).text()).toBe(
      "<h1>hi</h1>",
    );
  });

  test("drops symlinks, so a file of the server is never served", async () => {
    const src = join(root, "src");
    await Bun.write(join(src, "index.html"), "hi");
    await symlink("/etc/hosts", join(src, "link"));
    await Bun.$`tar czf ${root}/link.tgz -C ${src} index.html link`;
    const dir = join(root, "link");
    await untar(Bun.file(join(root, "link.tgz")), dir);
    expect(await readdir(dir)).toEqual(["index.html"]);
  });

  test("refuses an entry outside of the target", async () => {
    const dir = join(root, "evil");
    await expect(
      untar(await gz({ "../escape.txt": "x" }), dir),
    ).rejects.toThrow("outside");
    expect(await Bun.file(join(root, "escape.txt")).exists()).toBe(false);
  });

  test("refuses what is not a tarball", async () => {
    await expect(
      untar(new Blob(["nope"]), join(root, "bad")),
    ).rejects.toThrow();
  });

  test("refuses an archive that unpacks past the limit", async () => {
    const bomb = await gz({ "zeros.txt": "0".repeat(1_000_000) });
    expect(bomb.size).toBeLessThan(10_000);
    await expect(untar(bomb, join(root, "bomb"), 100_000)).rejects.toThrow(
      "unpacks past",
    );
  });
});
