import { useEffect, useState } from "react";

import { parse, talkFiles } from "@/lib/talk/forge";
import { renderTalk } from "@/lib/talk/render";
import { srcdoc } from "@/lib/talk/srcdoc";

type State =
  | { step: "reading" | "rendering"; repo: string }
  | { step: "shown"; page: string; title: string }
  | { step: "failed"; error: string };

const FORGES = "github.com|gitlab.com|codeberg.org";

/**
 * /render/<forge>/<owner>/<repo>[@ref]/<folder>: the talk of a public
 * repository, read and built by the browser, shown full page.
 */
export function RenderPage() {
  const [state, setState] = useState<State>({ step: "reading", repo: "" });

  useEffect(() => {
    const path = decodeURIComponent(
      window.location.pathname.slice("/render/".length),
    );
    const lang = new URLSearchParams(window.location.search).get("lang");
    const source = parse(path);
    if (!source) {
      setState({
        step: "failed",
        error: `not a talk: /render/<${FORGES}>/<owner>/<repo>[@ref]/<folder>`,
      });
      return;
    }
    const repo = `${source.host}/${source.repo}`;
    let live = true;
    (async () => {
      setState({ step: "reading", repo });
      const { files } = await talkFiles(source);
      if (!live) return;
      setState({ step: "rendering", repo });
      const built = await renderTalk(files, lang ?? undefined);
      const page = srcdoc(built, Number(window.location.hash.slice(1)) || 0);
      const title = /<title>([^<]*)<\/title>/i.exec(page)?.[1] ?? source.repo;
      if (live) setState({ step: "shown", page, title });
    })().catch((e) => {
      if (live)
        setState({
          step: "failed",
          error: e instanceof Error ? e.message : String(e),
        });
    });
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    if (state.step === "shown") document.title = state.title;
  }, [state]);

  if (state.step === "shown")
    return (
      <iframe
        title={state.title}
        // the talk of a stranger: scripts run, without the origin of slidesk.link
        sandbox="allow-scripts allow-popups"
        allow="fullscreen"
        srcDoc={state.page}
        className="fixed inset-0 h-dvh w-screen border-0 bg-black"
      />
    );

  return (
    <main className="flex min-h-dvh items-center justify-center p-6">
      {state.step === "failed" ? (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      ) : (
        <p className="text-sm text-muted-foreground">
          {state.step === "reading" ? "Reading" : "Building"} {state.repo}…
        </p>
      )}
    </main>
  );
}
