import { safeJoin } from "./paths";

/** The most a hosted talk may weigh once unpacked. */
export const MAX_UNPACKED = 200 * 1024 * 1024;

/** Gunzip `data`, refusing it past `max` bytes: a small archive can unpack huge. */
export const gunzip = async (data: Blob | ReadableStream, max: number) => {
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = (data instanceof Blob ? data.stream() : data)
    .pipeThrough(new DecompressionStream("gzip"))
    .getReader();
  for (let r = await reader.read(); !r.done; r = await reader.read()) {
    size += r.value.length;
    if (size > max) {
      await reader.cancel();
      throw new Error(`the archive unpacks past ${max >> 20} MB`);
    }
    chunks.push(r.value);
  }
  return new Uint8Array(Bun.concatArrayBuffers(chunks));
};

/**
 * Write the regular files of a gzipped tarball under `dir`. Symlinks,
 * hardlinks and devices are dropped: a link to a file of the server would
 * be served back by /s/:uuid. Entries that resolve outside `dir` are refused.
 */
export const untar = async (
  data: Blob,
  dir: string,
  max = MAX_UNPACKED,
): Promise<void> => {
  const files = await new Bun.Archive(await gunzip(data, max)).files();
  for (const [name, file] of files) {
    const path = safeJoin(dir, name);
    if (!path) throw new Error(`${name} is outside of the archive`);
    await Bun.write(path, file);
  }
};
