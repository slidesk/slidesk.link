import {
  ArrowRight,
  Blocks,
  ChevronLeft,
  ChevronRight,
  CloudUpload,
  GitBranch,
  LayoutTemplate,
  Palette,
  Play,
  Plug,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { CodeBlock } from "@/components/CodeBlock";
import { HeroSteps } from "@/components/HeroSteps";
import { InstallCommand } from "@/components/InstallCommand";
import { Logo } from "@/components/Logo";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { buttonVariants } from "@/components/ui/button";
import { useDocumentTitle } from "@/lib/hooks/use-document-title";
import { useMe } from "@/lib/queries";
import { encodeTalk } from "@/lib/share";
import { cn } from "@/lib/utils";

const DEMO_MD = `# My talk

## Why Markdown?

- Text you can diff
- Slides you can version
- No click, no drag, no lost hour`;

const RENDER_URLS = `https://slidesk.link/render/github.com/OWNER/REPO/path/to/talk
https://slidesk.link/render/codeberg.org/OWNER/REPO@v1.0/path/to/talk
https://slidesk.link/render/gitlab.com/GROUP/SUBGROUP/REPO/-/path/to/talk
https://slidesk.link/render/github.com/OWNER/REPO/path/to/talk?lang=fr`;

const LINK_YML = `title: Your title
abstract: |
  Your abstract
url: https://www.host.tld/path/to/your/slides
sessions:
  - date: 2025-03-12
    location: A nice meetup
    link: https://www.your-event.tld/path/to/your/program
    slides: https://your.hosted.slides.tld
    video: https://www.your-video-provider.tld/path/to/your/video
    status: accepted | rejected | declined | pending
  - date: 2025-03-12
    location: Another nice meetup
    link: https://www.your-event.tld/path/to/your/program
    slides: https://your.hosted.slides.tld
    video: https://www.your-video-provider.tld/path/to/your/video`;

const PLUGIN_JSON = `{
  "addScripts": ["plugins/YOUR_PLUGIN/YOUR_PLUGIN.js"],
  "addStyles": ["plugins/YOUR_PLUGIN/YOUR_PLUGIN.css"],
  "tags": ["YOUR_PLUGIN", "and", "others", "tags", "to", "find", "it"]
}`;

const WAYS = [
  {
    icon: CloudUpload,
    title: "Host it",
    text: "One command puts your talk online for 72 hours, with link previews and a remote-driven speaker view.",
    code: "slidesk link host",
  },
  {
    icon: GitBranch,
    title: "Render it from git",
    text: "Push to GitHub, GitLab or Codeberg: the URL of your folder is your talk, and it follows your commits.",
    code: "slidesk.link/render/github.com/you/talks/my-talk",
    href: "#git",
  },
  {
    icon: Play,
    title: "Try it in the playground",
    text: "Write Markdown in your browser and watch the slides change. Share it as a link, nothing to install.",
    code: "slidesk.link/playground",
    to: "/playground",
  },
];

const HUB = [
  { icon: Plug, label: "Plugins", to: "/plugins" },
  { icon: Palette, label: "Themes", to: "/themes" },
  { icon: Blocks, label: "Components", to: "/components" },
  { icon: LayoutTemplate, label: "Templates", to: "/templates" },
];

const Code = ({ children }: { children: string }) => (
  <code className="rounded bg-muted px-1 py-0.5 text-sm">{children}</code>
);

function Section({
  id,
  title,
  lead,
  children,
}: {
  id?: string;
  title: string;
  lead?: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-20 space-y-6">
      <div className="space-y-2">
        <h2 className="text-3xl font-bold tracking-tight">{title}</h2>
        {lead && <p className="max-w-2xl text-muted-foreground">{lead}</p>}
      </div>
      {children}
    </section>
  );
}

// the demo talk's slides: a heading opens one, its "- " lines are the list
const DEMO_SLIDES = DEMO_MD.split(/\n(?=#)/).map((block) => {
  const [head, ...lines] = block.trim().split("\n");
  return {
    title: head.replace(/^#+ /, ""),
    cover: head.startsWith("# "),
    items: lines.filter((l) => l.startsWith("- ")).map((l) => l.slice(2)),
  };
});

/** The demo talk as SliDesk shows it: click or use the arrows to move. */
function SlideMock() {
  const [index, setIndex] = useState(0);
  const go = (step: number) =>
    setIndex((i) => (i + step + DEMO_SLIDES.length) % DEMO_SLIDES.length);
  const slide = DEMO_SLIDES[index];
  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={() => go(1)}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft") go(-1);
          if (e.key === "ArrowRight") go(1);
        }}
        aria-label={`Slide ${index + 1} of ${DEMO_SLIDES.length}, next slide`}
        className={cn(
          "glow flex aspect-video w-full flex-col justify-center gap-4 rounded-lg border bg-card p-8 text-left shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          slide.cover && "items-center text-center",
        )}
      >
        <h3
          className={cn(
            "font-bold tracking-tight",
            slide.cover ? "text-4xl sm:text-5xl" : "text-2xl sm:text-3xl",
          )}
        >
          {slide.title}
        </h3>
        {slide.items.length > 0 && (
          <ul className="space-y-2 text-base sm:text-lg">
            {slide.items.map((item) => (
              <li key={item} className="flex gap-2">
                <span className="text-primary">▸</span>
                {item}
              </li>
            ))}
          </ul>
        )}
      </button>
      <div className="flex items-center justify-end gap-1 text-muted-foreground">
        <button
          type="button"
          onClick={() => go(-1)}
          aria-label="Previous slide"
          className={buttonVariants({ variant: "ghost", size: "icon" })}
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <span className="font-mono text-xs">
          {index + 1} / {DEMO_SLIDES.length}
        </span>
        <button
          type="button"
          onClick={() => go(1)}
          aria-label="Next slide"
          className={buttonVariants({ variant: "ghost", size: "icon" })}
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

export function HomePage() {
  useDocumentTitle("SliDesk.link — Write in Markdown, present anywhere");
  const { data: me } = useMe();
  const [demoHref, setDemoHref] = useState("/playground");
  useEffect(() => {
    encodeTalk(DEMO_MD).then((md) => setDemoHref(`/playground#md=${md}`));
  }, []);

  return (
    <>
      <div className="gradient-hero border-b">
        <div className="container flex flex-col items-center gap-10 py-20 text-center sm:py-28">
          <div className="flex flex-col items-center gap-6">
            <Logo big />
            <h1 className="text-balance text-4xl font-extrabold tracking-tight sm:text-6xl">
              Write in Markdown.
              <br />
              <span className="text-primary">Present anywhere.</span>
            </h1>
            <p className="max-w-2xl text-balance text-lg text-muted-foreground">
              SliDesk turns a Markdown file into a talk. SliDesk.link puts it
              online, renders it straight from your git repository and gives
              every talk you give a page of its own.
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-3">
            <Link to="/playground" className={buttonVariants({ size: "lg" })}>
              Try it in your browser <ArrowRight className="h-4 w-4" />
            </Link>
            {me ? (
              <Link
                to="/profile"
                className={buttonVariants({ size: "lg", variant: "outline" })}
              >
                Go to your profile
              </Link>
            ) : (
              <a
                href="/login/"
                className={buttonVariants({ size: "lg", variant: "outline" })}
              >
                Login with GitHub
              </a>
            )}
          </div>
          <div className="w-full max-w-md">
            <InstallCommand command="curl -fsSL https://slidesk.link/install.sh | sh" />
          </div>

          <div className="grid w-full max-w-5xl items-center gap-6 pt-6 text-left md:grid-cols-2 [&>*]:min-w-0">
            <CodeBlock code={DEMO_MD} language="plaintext" filename="main.md" />
            <SlideMock />
          </div>
          <a href={demoHref} className={buttonVariants({ variant: "link" })}>
            Edit this talk in the playground <ArrowRight className="h-4 w-4" />
          </a>
        </div>
      </div>

      <main className="container space-y-24 py-20">
        <Section
          title="One talk, three ways to show it"
          lead="Your slides stay a folder of text files. Pick how they reach the screen."
        >
          <div className="grid gap-6 md:grid-cols-3">
            {WAYS.map((way) => {
              const body = (
                <>
                  <way.icon className="h-8 w-8 text-primary" />
                  <h3 className="text-lg font-semibold">{way.title}</h3>
                  <p className="flex-1 text-sm text-muted-foreground">
                    {way.text}
                  </p>
                  <code className="block overflow-x-auto whitespace-nowrap rounded bg-muted px-2 py-1 text-xs">
                    {way.code}
                  </code>
                </>
              );
              const card =
                "flex min-w-0 flex-col gap-3 rounded-lg border bg-card p-6 transition-colors";
              if (way.to)
                return (
                  <Link
                    key={way.title}
                    to={way.to}
                    className={cn(card, "hover:border-primary")}
                  >
                    {body}
                  </Link>
                );
              if (way.href)
                return (
                  <a
                    key={way.title}
                    href={way.href}
                    className={cn(card, "hover:border-primary")}
                  >
                    {body}
                  </a>
                );
              return (
                <div key={way.title} className={card}>
                  {body}
                </div>
              );
            })}
          </div>
        </Section>

        <Section
          id="git"
          title="Present straight from your git repository"
          lead="Push your talk to a public repository on GitHub, GitLab or Codeberg, then open it on SliDesk.link: no install, no upload."
        >
          <CodeBlock code={RENDER_URLS} language="plaintext" filename="URL" />
          <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
            <li>
              The last part is the folder holding your <Code>main.md</Code>,
              leave it out when the talk is at the root.
            </li>
            <li>
              <Code>@ref</Code> picks a branch, a tag or a commit (default
              branch otherwise).
            </li>
            <li>
              On GitLab, groups can nest: <Code>/-/</Code> says where the
              repository ends.
            </li>
            <li>
              <Code>?lang=fr</Code> shows a translation of the talk.
            </li>
            <li>
              <Code>?fresh</Code> renders your latest commit right away.
            </li>
            <li>
              Markdown, styles, translations, images, fonts, media, templates,
              themes, plugins and components are used; components run in a
              sandbox, with no file, network nor import, and the server hooks of
              plugins are not run. Otherwise a new commit shows up within 50
              minutes.
            </li>
          </ul>
        </Section>

        <Section
          title="Get started with the CLI"
          lead="Link your device once, then host or publish from the folder of your talk."
        >
          <HeroSteps />
        </Section>

        <Section
          title="A page for every talk you give"
          lead="Add a link.yml at the root of your presentation: each session where you give the talk shows up on your public page, with its slides and video."
        >
          <CodeBlock code={LINK_YML} language="yaml" filename="link.yml" />
          <InstallCommand command="slidesk link push" />
        </Section>

        <Section
          title="Share with the community"
          lead="Plugins, themes, components and templates made by speakers, one command away."
        >
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            {HUB.map((hub) => (
              <Link
                key={hub.to}
                to={hub.to}
                className="flex items-center gap-3 rounded-lg border bg-card p-4 font-medium transition-colors hover:border-primary"
              >
                <hub.icon className="h-5 w-5 text-primary" />
                {hub.label}
              </Link>
            ))}
          </div>
          <Accordion type="multiple">
            <AccordionItem value="plugin">
              <AccordionTrigger>Publish a plugin</AccordionTrigger>
              <AccordionContent className="space-y-4">
                <InstallCommand command="slidesk plugin push YOUR_PLUGIN" />
                <p className="text-muted-foreground">
                  Others will install it with
                </p>
                <InstallCommand command="slidesk plugin install @YOUR_USER_SLUG/YOUR_PLUGIN" />
                <p className="text-muted-foreground">
                  Write your <Code>plugin.json</Code> like this:
                </p>
                <CodeBlock
                  code={PLUGIN_JSON}
                  language="json"
                  filename="plugin.json"
                />
                <p className="text-sm text-muted-foreground">
                  The <Code>README.md</Code> is used as the description on your
                  SliDesk.link page.
                </p>
              </AccordionContent>
            </AccordionItem>
            <AccordionItem value="theme">
              <AccordionTrigger>Publish a theme</AccordionTrigger>
              <AccordionContent className="space-y-4">
                <InstallCommand command="slidesk theme push YOUR_THEME" />
                <p className="text-muted-foreground">
                  Create a <Code>README.md</Code> in your folder to add a
                  description. To add previews, create a <Code>preview</Code>{" "}
                  sub-directory with <Code>.webp</Code> images (width 320px).
                </p>
              </AccordionContent>
            </AccordionItem>
          </Accordion>
        </Section>
      </main>
    </>
  );
}
