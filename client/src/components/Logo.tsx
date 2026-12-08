import { cn } from "@/lib/utils";

// inlined, not an <img>: an <img> follows the OS's color scheme, never the
// site's dark toggle; currentColor follows the text (black, or white in dark)
function LogoMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 256 256"
      aria-hidden="true"
      className={className}
      fill="none"
      strokeWidth="14"
    >
      <circle cx="149.95" cy="72.23" r="36.22" stroke="#999" />
      <ellipse cx="128" cy="163.51" rx="88.25" ry="56.48" stroke="#999" />
      <path
        stroke="currentColor"
        d="M128 107.03c48.74 0 88.25 25.29 88.25 56.48s-39.51 56.48-88.25 56.48c-33.72 0-63.02-12.1-77.88-29.89"
      />
      <path
        stroke="currentColor"
        strokeLinecap="round"
        d="M144.11 107.98c-41.53-4.76-66.08 8.98-68.24 18.96-3.77 17.45 18.76 23.4 37.85 30.11 26.5 9.31 28.48 26.57 20.95 39.79-11.45 20.11-65.69 20.6-87.92-11.22"
      />
      <g fill="#999" stroke="#999" strokeWidth="1" strokeMiterlimit="10">
        <ellipse cx="155.7" cy="66.47" rx="5.29" ry="5.76" />
        <path d="M186.17 69.62s15.38-1.47 17.28 1.35c1.35 6.92-12.66 13.48-18.25 13.48" />
      </g>
    </svg>
  );
}

export function Logo({
  big = false,
  className,
}: {
  big?: boolean;
  className?: string;
}) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <LogoMark className={big ? "h-9 w-9" : "h-6 w-6"} />
      <span
        className={cn(
          "font-bold tracking-tight",
          big ? "text-2xl sm:text-3xl" : "text-lg",
        )}
      >
        SliDesk<span className="text-primary">.link</span>
      </span>
    </span>
  );
}
