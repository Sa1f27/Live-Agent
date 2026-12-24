import { hasAgent, hasLine, loadOwn } from "../api";
import { clock, inSeconds, Script, type Outcome } from "../call/Script";
import type { Channel } from "../call/useCall";
import { Header } from "../components/Header";
import { Link } from "../router";

function verdict(status: string, channel: Channel): [title: string, text: string] {
  if (channel === "phone") {
    const own = hasLine(loadOwn());
    const known: Record<string, [string, string]> = {
      voicemail: ["Your voicemail answered", "The agent left a short message. Call again when you can pick up."],
      busy: ["Your line was busy", "Call again when it's free."],
      declined: ["The call was declined", "Either you or your carrier rejected it. You can still talk to the agent in the browser."],
      "no-answer": ["Nobody picked up", "Call again when your phone is near you."],
      unreachable: ["That number can't be reached", "Check the digits and the country code."],
      failed: [
        "The call didn't connect",
        own ? "Your carrier didn't accept it. Check the address, username and password of your line." : "Something went wrong on the line. Try again in a minute, or talk in the browser.",
      ],
      dialing: ["The call was cancelled", "Your phone didn't ring, or stopped ringing."],
      ringing: ["The call was cancelled", "Your phone stopped ringing."],
    };
    if (known[status]) return known[status];
  }
  if (status === "no-model") return ["Your LLM stopped answering", "The provider is busy, or the key has no credit left. Try again in a minute, or choose another model in your setup."];
  if (status === "no-agent") return ["The agent didn't join", "It may be starting up. Try again in a minute."];
  return hasAgent(loadOwn())
    ? ["Call ended", "This page has the only copy of what was said. Change the prompt and call again to hear the difference."]
    : ["Thanks for calling", "Add your own prompt to hear the same agent as someone else."];
}

export function Ended({ channel, outcome, onAgain, onClose }: { channel: Channel; outcome: Outcome; onAgain: () => void; onClose: () => void }) {
  const { status, seconds, replies, lines, cards } = outcome;
  const [title, text] = verdict(status, channel);
  const times = replies.map((r) => r.ms).sort((a, b) => a - b);
  const typical = times[Math.floor(times.length / 2)];
  const facts = [
    seconds > 0 && ["Call time", clock(seconds)],
    typical !== undefined && ["Typical reply", inSeconds(typical)],
    cards.length > 0 && ["Projects shown", cards.map((c) => c.title).join(", ")],
  ].filter(Boolean) as [string, string][];

  return (
    <div className="flex min-h-svh flex-col [--agent:var(--color-pink)]">
      <Header onNavigate={onClose} />
      <main className="gutter grid flex-1 content-start gap-x-20 gap-y-14 pt-8 pb-16 wide:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] wide:pt-16">
        <div>
          <h1 className="display max-w-[12ch] text-[clamp(2.75rem,6.4vw,6.5rem)]">{title}</h1>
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
          </div>
          {facts.length > 0 && (
            <dl className="mt-14 grid max-w-[30rem] gap-3 text-[1.0625rem]">
              {facts.map(([name, value]) => (
                <div key={name} className="flex justify-between gap-6 border-t border-line pt-3">
                  <dt className="text-muted">{name}</dt>
                  <dd className="text-right font-medium tabular-nums">{value}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
        {lines.length > 0 && (
          <section aria-labelledby="script" className="wide:pt-3">
            <h2 id="script" className="mb-6 text-[1.375rem] font-semibold tracking-tight">
              What was said
            </h2>
            <Script lines={lines} />
          </section>
        )}
      </main>
    </div>
  );
}
