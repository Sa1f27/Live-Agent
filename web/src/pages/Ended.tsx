import { hasAgent, hasLine, loadOwn } from "../api";
import { clock, inSeconds, Script, type Outcome } from "../call/Script";
import type { Channel, Step } from "../call/useCall";
import { Header } from "../components/Header";
import { Link } from "../router";

function verdict(status: string, channel: Channel): [title: string, text: string] {
  if (channel === "phone") {
    const own = hasLine(loadOwn());
    const known: Record<string, [string, string]> = {
      answered: ["The call was picked up", "It ended before the agent could tell who answered."],
      screener: ["A call screener answered", "The person didn't take the call."],
      voicemail: ["A voicemail answered", "The agent left a short message."],
      menu: ["A phone menu answered", "The agent hung up."],
      recording: ["The number isn't available", "The phone may be switched off or out of reach."],
      busy: ["The line was busy", "Try again later."],
      declined: ["The call was declined", "The person or their carrier rejected it."],
      "no-answer": ["Nobody picked up", "The phone rang without an answer."],
      unreachable: ["That number can't be reached", "Check the digits and the country code."],
      failed: [
        "The call didn't connect",
        own ? "Check the address, username and password of your line." : "Try again in a minute.",
      ],
      dialing: ["The call was cancelled", "It ended before the phone rang."],
      ringing: ["The call was cancelled", "It ended while the phone was ringing."],
    };
    if (known[status]) return known[status];
  }
  if (status === "no-model") return ["Your LLM stopped answering", "The provider is busy, or the key has no credit left."];
  if (status === "no-speech") return ["Speech isn't available right now", channel === "phone" ? "The demo's speech credit may be used up. Talk to the agent in the browser on One model." : "The demo's speech credit may be used up. One model still works."];
  if (status === "no-agent") return ["The agent didn't join", "Try again in a moment."];
  return hasAgent(loadOwn())
    ? ["Call ended", "The transcript is only on this page."]
    : ["Call ended", "Add your own prompt in the setup."];
}

const STEPS: Record<string, string> = {
  dialing: "Dialing",
  ringing: "Ringing",
  answered: "Picked up",
  person: "Recognised a person",
  screener: "Recognised a call screener",
  voicemail: "Recognised a voicemail",
  menu: "Recognised a phone menu",
  recording: "Recognised an unavailable number",
  busy: "Busy",
  declined: "Declined",
  "no-answer": "Stopped ringing",
  unreachable: "Not reachable",
  failed: "Not connected",
  "no-model": "The LLM stopped answering",
  "no-speech": "Speech stopped working",
};

/** What happened on the line, in seconds since dialing. */
function Steps({ steps }: { steps: Step[] }) {
  return (
    <section aria-labelledby="steps" className="mt-14 max-w-[30rem]">
      <h2 id="steps" className="mb-5 text-[1.375rem] font-semibold tracking-tight">
        What happened
      </h2>
      <ol className="text-[1.0625rem]">
        {steps.map((s, i) => (
          <li key={s.at + s.status} className="relative flex justify-between gap-6 pb-4 pl-7 last:pb-0">
            {i < steps.length - 1 && <span aria-hidden className="absolute top-3 bottom-[-0.75rem] left-[5px] w-0.5 bg-line" />}
            <span aria-hidden className={`absolute top-[0.45rem] left-0 size-3 rounded-full ${i === steps.length - 1 ? "bg-pink" : "bg-ink"}`} />
            <span className="font-medium">{STEPS[s.status] ?? s.status}</span>
            <span className="text-muted tabular-nums">{inSeconds(s.at - (steps[0]?.at ?? s.at))}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function Ended({ channel, outcome, onAgain, onClose }: { channel: Channel; outcome: Outcome; onAgain: () => void; onClose: () => void }) {
  const { status, steps, carrier, seconds, replies, lines, cards } = outcome;
  const [title, text] = verdict(status, channel);
  const times = replies.map((r) => r.ms).sort((a, b) => a - b);
  const typical = times[Math.floor(times.length / 2)];
  const facts = [
    carrier && ["Carrier's answer", carrier],
    seconds > 0 && ["Call time", clock(seconds)],
    typical !== undefined && ["Typical reply", inSeconds(typical)],
    cards.length > 0 && ["Projects shown", cards.map((c) => c.title).join(", ")],
  ].filter(Boolean) as [string, string][];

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
          </div>
          {channel === "phone" && <Steps steps={steps} />}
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
            <Script lines={lines} channel={channel} />
          </section>
        )}
      </main>
    </div>
  );
}
