import { Download, Link2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { InstallCommand } from "@/components/InstallCommand";
import { Button } from "@/components/ui/button";
import { useDocumentTitle } from "@/lib/hooks/use-document-title";
import { decodeTalk, encodeTalk } from "@/lib/share";

const STARTER = `# My talk

## Hello 👋

Each \`##\` starts a slide. Press **→** in the preview to go on.

/*
Speaker notes: only you see them, in the speaker view.
*/

## Markdown, as you know it

- **bold**, *italic*, \`code\`
- [links](https://slidesk.link)
- lists, images, tables…

## Your turn

Edit the text on the left: the slides follow.

Share this talk with the **Share** button, then install SliDesk to present it.
`;

// a render a short while after the last key, not one per key
const DELAY = 600;

type Rendered = { url?: string; error?: string };

const render = async (markdown: string): Promise<Rendered> => {
  const res = await fetch("/api/playground/render", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ files: { "main.md": markdown } }),
  });
  const body = await res.json().catch(() => ({}));
  return res.ok ? { url: body.url } : { error: body.error ?? res.statusText };
};

const download = (markdown: string) => {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([markdown], { type: "text/markdown" }),
  );
  link.download = "main.md";
  link.click();
  URL.revokeObjectURL(link.href);
};

export function PlaygroundPage() {
  useDocumentTitle("Playground | SliDesk.link");
  const [markdown, setMarkdown] = useState<string | undefined>(undefined);
  const [preview, setPreview] = useState<Rendered>({});
  const [slide, setSlide] = useState(0);
  const latest = useRef(0);

  // a shared link opens its talk, otherwise the starter one
  useEffect(() => {
    const shared = new URLSearchParams(window.location.hash.slice(1)).get("md");
    if (!shared) return setMarkdown(STARTER);
    decodeTalk(shared).then((md) => setMarkdown(md ?? STARTER));
  }, []);

  useEffect(() => {
    if (markdown === undefined) return;
    const call = ++latest.current;
    const timer = setTimeout(async () => {
      const rendered: Rendered = await render(markdown).catch(() => ({
        error: "slidesk.link cannot be reached",
      }));
      // an older render coming back late does not replace a newer one
      // a talk that cannot be built keeps the last preview, with the reason
      if (call === latest.current)
        setPreview((p) => (rendered.url ? rendered : { ...p, ...rendered }));
    }, DELAY);
    return () => clearTimeout(timer);
  }, [markdown]);

  // the preview keeps the slide being edited: the slide the cursor is in
  const follow = (text: string, cursor: number) =>
    setSlide(
      Math.max(0, (text.slice(0, cursor).match(/(^|\n)## /g) ?? []).length - 1),
    );

  const share = async () => {
    if (markdown === undefined) return;
    const url = `${window.location.origin}/playground#md=${await encodeTalk(markdown)}`;
    window.history.replaceState(null, "", url);
    await navigator.clipboard.writeText(url);
    toast.success("Link copied: it holds the whole talk");
  };

  return (
    <main className="container flex flex-col gap-4 py-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Playground</h1>
          <p className="text-sm text-muted-foreground">
            Write Markdown, see your slides. Nothing to install.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={share}>
            <Link2 className="mr-2 h-4 w-4" /> Share
          </Button>
          <Button
            variant="outline"
            onClick={() => markdown !== undefined && download(markdown)}
          >
            <Download className="mr-2 h-4 w-4" /> main.md
          </Button>
        </div>
      </div>

      <div className="grid min-h-[70vh] gap-4 lg:grid-cols-2">
        <textarea
          aria-label="Markdown of the talk"
          className="min-h-[50vh] resize-none rounded-md border bg-muted/30 p-4 font-mono text-sm leading-relaxed focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          spellCheck={false}
          value={markdown ?? ""}
          onChange={(e) => {
            setMarkdown(e.target.value);
            follow(e.target.value, e.target.selectionStart);
          }}
          onSelect={(e) =>
            follow(e.currentTarget.value, e.currentTarget.selectionStart)
          }
        />
        <div className="flex flex-col gap-2">
          <div className="relative aspect-video w-full overflow-hidden rounded-md border bg-black">
            {preview.url && (
              <iframe
                title="Preview of the talk"
                // the talk of a stranger: scripts run, without the origin of slidesk.link
                sandbox="allow-scripts allow-popups"
                src={`${preview.url}#${slide}`}
                className="absolute inset-0 h-full w-full"
              />
            )}
          </div>
          {preview.error && (
            <p role="alert" className="text-sm text-destructive">
              {preview.error}
            </p>
          )}
          <p className="text-xs text-muted-foreground">
            Click the preview, then ← → to move, <b>o</b> for the overview.
          </p>
        </div>
      </div>

      <section className="flex flex-col gap-2 rounded-md border p-4">
        <h2 className="font-semibold">Present it for real</h2>
        <p className="text-sm text-muted-foreground">
          Speaker view on your phone, the audience following on theirs, exports
          to PDF, PowerPoint or images: install SliDesk, save{" "}
          <code>main.md</code> in a directory, and run <code>slidesk</code> in
          it.
        </p>
        <InstallCommand command="curl -fsSL https://slidesk.link/install.sh | sh" />
      </section>
    </main>
  );
}
