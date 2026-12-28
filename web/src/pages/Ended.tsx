import { Script, type Outcome } from "../call/Script";
import type { Channel } from "../call/useCall";
import { Header } from "../components/Header";
import { Details, verdict } from "../components/Record";
import { Link } from "../router";

export function Ended({ channel, outcome, onAgain, onClose }: { channel: Channel; outcome: Outcome; onAgain: () => void; onClose: () => void }) {
  const { status, lines } = outcome;
  const [title, text] = verdict(status, channel);

  return (
    <div className="flex min-h-svh flex-col [--agent:var(--color-pink)]">
      <Header onNavigate={onClose} />
      <main className="gutter grid flex-1 content-start gap-x-20 gap-y-14 pt-8 pb-16 wide:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] wide:pt-16">
        <div>
          <h1 className="title max-w-[12ch]">{title}</h1>
          <p className="mt-6 max-w-[30rem] text-[1.125rem] leading-relaxed text-muted">{text}</p>
          <div className="mt-8 flex flex-wrap items-center gap-x-7 gap-y-4">
            <button onClick={onAgain} className="action bg-ink text-white">
              Call again
            </button>
            <Link href="/" onClick={onClose} className="text-link py-2">
              Choose another way
            </Link>
            <Link href="/setup" onClick={onClose} className="text-link py-2">
              Change the setup
            </Link>
            <Link href="/history" onClick={onClose} className="text-link py-2">
              See the history
            </Link>
          </div>
          <Details channel={channel} outcome={outcome} />
        </div>
        {lines.length > 0 && (
          <section aria-labelledby="script" className="wide:pt-3">
            <h2 id="script" className="mb-6 text-[1.375rem] font-semibold tracking-tight">
              What was said
            </h2>
            <Script lines={lines} channel={channel} />
          </section>
        )}
      </main>
    </div>
  );
}
