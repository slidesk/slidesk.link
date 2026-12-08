// renders talks away from the page: slidesk compiles WebAssembly
// synchronously, which only a worker may do, and a talk that never ends is
// stopped by terminating the worker
import render from "slidesk/render/browser";

type Request = {
  id: number;
  files: Record<string, string | Uint8Array>;
  lang?: string;
};

self.onmessage = async ({ data }: MessageEvent<Request>) => {
  try {
    const files = await render(data.files, { lang: data.lang });
    self.postMessage({ id: data.id, files });
  } catch (e) {
    self.postMessage({
      id: data.id,
      error: e instanceof Error ? e.message : String(e),
    });
  }
};
