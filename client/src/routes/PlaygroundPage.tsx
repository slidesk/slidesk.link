import { Download, Link2, Plus, X } from "lucide-react";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { InstallCommand } from "@/components/InstallCommand";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useDocumentTitle } from "@/lib/hooks/use-document-title";
import { fragmentOf, type TalkFiles, talkOf } from "@/lib/share";
import { cn } from "@/lib/utils";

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

const render = async (files: TalkFiles): Promise<Rendered> => {
  const res = await fetch("/api/playground/render", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ files }),
  });
  const body = await res.json().catch(() => ({}));
  return res.ok ? { url: body.url } : { error: body.error ?? res.statusText };
};

const download = (name: string, text: string) => {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
  link.download = name.split("/").pop() ?? name;
  link.click();
  URL.revokeObjectURL(link.href);
};

export function PlaygroundPage() {
  useDocumentTitle("Playground | SliDesk.link");
  const [files, setFiles] = useState<TalkFiles | undefined>(undefined);
  // the file shown in the editor
  const [open, setOpen] = useState("main.md");
  const [newName, setNewName] = useState("");
  const [preview, setPreview] = useState<Rendered>({});
  const [slide, setSlide] = useState(0);
  const latest = useRef(0);

  // a shared link opens its talk, otherwise the starter one
  useEffect(() => {
    talkOf(window.location.hash).then((shared) =>
      setFiles(shared ?? { "main.md": STARTER }),
    );
  }, []);

  useEffect(() => {
    if (files === undefined) return;
    const call = ++latest.current;
    const timer = setTimeout(async () => {
      const rendered: Rendered = await render(files).catch(() => ({
        error: "slidesk.link cannot be reached",
      }));
      // an older render coming back late does not replace a newer one
      // a talk that cannot be built keeps the last preview, with the reason
      if (call === latest.current)
        setPreview((p) => (rendered.url ? rendered : { ...p, ...rendered }));
    }, DELAY);
    return () => clearTimeout(timer);
  }, [files]);

  // the preview keeps the slide being edited: the slide the cursor is in
  const follow = (text: string, cursor: number) => {
    if (open === "main.md")
      setSlide(
        Math.max(
          0,
          (text.slice(0, cursor).match(/(^|\n)## /g) ?? []).length - 1,
        ),
      );
  };

  // the server says which names a talk may hold: a refusal shows as an error
  const add = (e: FormEvent) => {
    e.preventDefault();
    const name = newName.trim().replace(/^\/+/, "");
    if (!name || !files) return;
    if (!(name in files)) setFiles({ ...files, [name]: "" });
    setOpen(name);
    setNewName("");
  };

  const remove = (name: string) => {
    if (!files) return;
    const { [name]: _, ...rest } = files;
    setFiles(rest);
    if (open === name) setOpen("main.md");
  };

  const share = async () => {
    if (files === undefined) return;
    const url = `${window.location.origin}/playground#${await fragmentOf(files)}`;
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
            onClick={() => files && download(open, files[open] ?? "")}
          >
            <Download className="mr-2 h-4 w-4" /> {open.split("/").pop()}
          </Button>
        </div>
      </div>

      <div className="grid min-h-[70vh] gap-4 lg:grid-cols-2">
        <div className="flex flex-col gap-2">
          <div
            role="tablist"
            aria-label="Files of the talk"
            className="flex flex-wrap items-center gap-1"
          >
            {Object.keys(files ?? {}).map((name) => (
              <div
                key={name}
                className={cn(
                  "flex items-center rounded-md border text-xs",
                  name === open
                    ? "bg-muted font-medium"
                    : "text-muted-foreground",
                )}
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={name === open}
                  className="px-2 py-1 font-mono"
                  onClick={() => setOpen(name)}
                >
                  {name}
                </button>
                {name !== "main.md" && (
                  <button
                    type="button"
                    aria-label={`Remove ${name}`}
                    className="pr-1.5 hover:text-destructive"
                    onClick={() => remove(name)}
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
            ))}
            <form onSubmit={add} className="flex items-center gap-1">
              <Input
                aria-label="Name of a new file"
                placeholder="components/qrcode.mjs"
                className="h-7 w-52 font-mono text-xs"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
              />
              <Button
                type="submit"
                size="sm"
                variant="ghost"
                className="h-7 px-2"
                aria-label="Add the file"
              >
                <Plus className="h-4 w-4" />
              </Button>
            </form>
          </div>
          <textarea
            aria-label={`Text of ${open}`}
            className="min-h-[50vh] flex-1 resize-none rounded-md border bg-muted/30 p-4 font-mono text-sm leading-relaxed focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            spellCheck={false}
            value={files?.[open] ?? ""}
            onChange={(e) => {
              if (files) setFiles({ ...files, [open]: e.target.value });
              follow(e.target.value, e.target.selectionStart);
            }}
            onSelect={(e) =>
              follow(e.currentTarget.value, e.currentTarget.selectionStart)
            }
          />
          <p className="text-xs text-muted-foreground">
            Add the components, themes, templates and plugins of your talk:{" "}
            <code>components/x.mjs</code>, <code>themes/t/theme.css</code>,{" "}
            <code>templates/t/t.sdt</code>, <code>plugins/p/plugin.json</code>…
            Components run in a sandbox: no file, network nor import.
          </p>
        </div>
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
          <code>main.md</code> and the other files in a directory, and run{" "}
          <code>slidesk</code> in it.
        </p>
        <InstallCommand command="curl -fsSL https://slidesk.link/install.sh | sh" />
      </section>
    </main>
  );
}
