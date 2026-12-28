import { ArrowLeft, Mic, Phone } from "lucide-react";
import { useState } from "react";
import { clock, Script } from "../call/Script";
import { Header } from "../components/Header";
import { Details, verdict } from "../components/Record";
import { forget, loadHistory, type Entry } from "../history";
import { Link } from "../router";

const time = (at: number) => new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
const day = (at: number) => {
  const daysAgo = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 86_400_000);
  return ["Today", "Yesterday"][daysAgo] ?? new Date(at).toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" });
};
const where = ({ channel, number }: Entry) => (channel === "web" ? "In the browser" : `Phone ending in ${number}`);

export function History() {
  const [entries, setEntries] = useState(loadHistory);
  const [chosen, setChosen] = useState<string | null>(null); // on a small screen the list comes first
  const open = entries.find((e) => e.id === chosen) ?? entries[0];
  const remove = (id?: string) => {
    setEntries(forget(id));
    setChosen(null);
  };

  return (
    <div data-first className="flex min-h-svh flex-col [--agent:var(--color-pink)] wide:h-svh">
      <Header />
      <main className="flex min-h-0 flex-1 flex-col">
        <div className={`gutter flex-wrap items-end justify-between gap-x-12 gap-y-4 pt-6 pb-8 low:pt-2 low:pb-5 ${chosen ? "hidden wide:flex" : "flex"}`}>
          <h1 className="display text-[clamp(2.75rem,min(5vw,9svh),5.25rem)]">History</h1>
          <p className="flex flex-wrap items-baseline gap-x-7 gap-y-2 text-[1rem] text-muted">
            Kept for 7 days, only in this browser.
            {entries.length > 0 && (
              <button onClick={() => remove()} className="text-link text-ink">
                Delete all
              </button>
            )}
          </p>
        </div>

        {!open ? (
          <div className="gutter flex flex-1 flex-col items-start justify-center gap-6 bg-surface py-14">
            <p className="text-[1.375rem] font-medium tracking-tight">Your conversations will appear here.</p>
            <Link href="/" className="action bg-pink text-white">
              Start one
            </Link>
          </div>
        ) : (
          <div className="grid min-h-0 flex-1 wide:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
            <ul aria-label="Conversations" className={`bg-sunk pb-6 wide:overflow-y-auto ${chosen ? "hidden wide:block" : ""}`}>
              {entries.map((e, i) => (
                <li key={e.id}>
                  {(i === 0 || day(entries[i - 1]!.at) !== day(e.at)) && <h2 className="gutter pt-6 pb-2 text-[0.9375rem] font-medium text-muted">{day(e.at)}</h2>}
                  <button
                    onClick={() => {
                      setChosen(e.id);
                      window.scrollTo(0, 0);
                    }}
                    aria-current={e === open || undefined}
                    className="gutter flex w-full items-center gap-4 py-3.5 text-left -outline-offset-2 hover:bg-surface/60 wide:aria-[current]:bg-surface"
                  >
                    {e.channel === "web" ? <Mic className="size-5 shrink-0" /> : <Phone className="size-5 shrink-0" />}
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold">{where(e)}</span>
                      <span className="block truncate text-[0.9375rem] text-muted">{e.outcome.lines.find((l) => l.you)?.text ?? verdict(e.outcome.status, e.channel)[0]}</span>
                    </span>
                    <span className="shrink-0 text-right text-[0.9375rem] text-muted tabular-nums">
                      <span className="block">{time(e.at)}</span>
                      {e.outcome.seconds > 0 && <span className="block">{clock(e.outcome.seconds)}</span>}
                    </span>
                  </button>
                </li>
              ))}
            </ul>

            <article key={open.id} aria-labelledby="chosen" className={`gutter bg-surface py-8 wide:overflow-y-auto wide:px-12 ${chosen ? "" : "hidden wide:block"}`}>
              <button onClick={() => setChosen(null)} className="mb-6 flex h-11 items-center gap-2 font-medium wide:hidden">
                <ArrowLeft className="size-5" /> All conversations
              </button>
              <div className="flex flex-wrap items-baseline justify-between gap-x-8 gap-y-2">
                <h2 id="chosen" className="text-[1.75rem] leading-tight font-semibold tracking-tight">
                  {verdict(open.outcome.status, open.channel)[0]}
                </h2>
                <button onClick={() => remove(open.id)} className="text-link">
                  Delete
                </button>
              </div>
              <p className="mt-1 text-muted">
                {where(open)}, {day(open.at)} at {time(open.at)}
              </p>
              {open.outcome.lines.length > 0 && (
                <div className="mt-8 max-w-[46rem]">
                  <Script lines={open.outcome.lines} channel={open.channel} />
                </div>
              )}
              <Details channel={open.channel} outcome={open.outcome} />
            </article>
          </div>
        )}
      </main>
    </div>
  );
}
