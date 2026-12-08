// A talk built in the browser, by slidesk/render/browser in a worker

export type TalkFiles = Record<string, string | Uint8Array>;
type Built = Record<string, Uint8Array>;

// a talk taking longer runs a component that never ends: its worker is stopped
const TIMEOUT = 10_000;

let worker: Worker | undefined;
let next = 0;
const pending = new Map<
  number,
  { resolve: (files: Built) => void; reject: (e: Error) => void }
>();

const stop = (reason: string) => {
  worker?.terminate();
  worker = undefined;
  // the renders waiting behind it are lost with it
  for (const { reject } of pending.values()) reject(new Error(reason));
  pending.clear();
};

const start = () => {
  const w = new Worker(new URL("./render.worker.ts", import.meta.url), {
    type: "module",
  });
  w.onmessage = ({ data }) => {
    const call = pending.get(data.id);
    if (!call) return;
    pending.delete(data.id);
    if (data.error) call.reject(new Error(data.error));
    else call.resolve(data.files);
  };
  w.onerror = (e) => {
    e.preventDefault();
    stop(e.message || "the talk cannot be rendered");
  };
  return w;
};

/** The static site of a talk: `index.html`, `slidesk.css`… by path. */
export const renderTalk = (files: TalkFiles, lang?: string) =>
  new Promise<Built>((resolve, reject) => {
    worker ??= start();
    const id = ++next;
    const timer = setTimeout(
      () => stop("the talk took too long to render"),
      TIMEOUT,
    );
    pending.set(id, {
      resolve: (built) => {
        clearTimeout(timer);
        resolve(built);
      },
      reject: (e) => {
        clearTimeout(timer);
        reject(e);
      },
    });
    worker.postMessage({ id, files, lang });
  });
