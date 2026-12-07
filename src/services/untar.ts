import { safeJoin } from "./paths";

/**
 * Write the regular files of a (gzipped) tarball under `dir`. Symlinks,
 * hardlinks and devices are dropped: a link to a file of the server would
 * be served back by /s/:uuid. Entries that resolve outside `dir` are refused.
 */
export const untar = async (data: Blob, dir: string): Promise<void> => {
  // ponytail: the whole archive is unpacked in memory, stream it if uploads grow
  const files = await new Bun.Archive(await data.bytes()).files();
  for (const [name, file] of files) {
    const path = safeJoin(dir, name);
    if (!path) throw new Error(`${name} is outside of the archive`);
    await Bun.write(path, file);
  }
};
