import { Link, usePath } from "../router";

const PAGES = [
  ["/", "Talk"],
  ["/setup", "Your setup"],
  ["/how", "How it works"],
  ["/build", "What I build"],
] as const;

export function Header({ onNavigate }: { onNavigate?: () => void }) {
  const path = usePath();
  return (
    <header className="gutter flex min-h-16 flex-wrap items-center justify-between gap-x-8 gap-y-1 py-2">
      <Link href="/" onClick={onNavigate} className="flex items-center gap-2.5 text-[1.125rem] font-semibold tracking-tight">
        <img src="/favicon.svg" alt="" className="size-7" /> Live Agent
      </Link>
      <nav aria-label="Main" className="-mx-1.5 flex flex-wrap text-[0.875rem] sm:-mx-2 sm:text-[0.9375rem] font-medium">
        {PAGES.map(([href, label]) => (
          <Link
            key={href}
            href={href}
            onClick={onNavigate}
            aria-current={path === href ? "page" : undefined}
            className="flex h-11 items-center px-1.5 text-muted underline-offset-8 hover:text-ink aria-[current]:text-ink aria-[current]:underline sm:px-3"
          >
            {label}
          </Link>
        ))}
        <a href="https://github.com/Sa1f27/Live-Agent" target="_blank" rel="noreferrer" className="hidden h-11 items-center text-muted hover:text-ink sm:flex sm:px-3">
          Code
        </a>
      </nav>
    </header>
  );
}
