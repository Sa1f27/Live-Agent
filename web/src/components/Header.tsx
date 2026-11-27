const PORTFOLIO = "https://huzaifah-dev.vercel.app";
const CODE = "https://github.com/Sa1f27/Live-Agent";

export function Header() {
  return (
    <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-5 py-5 sm:px-8">
      <a href={PORTFOLIO} className="flex items-center gap-2.5 font-semibold tracking-tight">
        <img src="/favicon.svg" alt="" className="size-7" />
        Huzaifah
      </a>
      <nav className="flex items-center gap-5 text-[15px] text-muted">
        <a href={PORTFOLIO} className="transition-colors hover:text-ink">
          Portfolio
        </a>
        <a href={CODE} className="transition-colors hover:text-ink">
          Code
        </a>
      </nav>
    </header>
  );
}
