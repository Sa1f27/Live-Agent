import { Header } from "../components/Header";
import { Link } from "../router";

const PATHS = [
  {
    name: "Browser",
    tone: "bg-pink text-white",
    steps: [
      ["You press start", "The page gets a token for one new room."],
      ["WebRTC", "Encrypted audio goes straight to LiveKit."],
      ["The agent joins", "It enters the room with your prompt and greets you."],
    ],
  },
  {
    name: "Phone",
    tone: "bg-stage text-pale",
    steps: [
      ["You enter a number", "The number and the call limits are checked."],
      ["SIP", "The agent joins first, then the phone rings."],
      ["Someone picks up", "The agent detects who answered."],
    ],
  },
] as const;

const ANSWERS = [
  ["A person", "Introduces itself and talks."],
  ["A voicemail", "Leaves a short message."],
  ["A call screener", "Says who is calling and waits."],
  ["A phone menu (IVR)", "Hangs up."],
  ["An unavailable number", "Hangs up."],
  ["Nobody speaks", "Says hello after a few seconds."],
  ["Busy, declined, no answer", "Shows the reason."],
] as const;

// One reply from a real test call, in ms: the line `person` prints in scripts/check_calls.py.
const TOTAL = 1195;
const REPLY = [
  ["Knows you have finished", 578, "A turn detector, not only silence."],
  ["The model's first word", 426, "Starts before the turn is confirmed."],
  ["The voice's first sound", 238, "Speaks while the rest is written."],
] as const;

const LIMITS = [
  ["Who can be called", "Mobile and landline numbers. No premium numbers."],
  ["How often", "Limits per visitor and day, two calls at a time."],
  ["Stop calling me", "Ask on the phone, and the number is blocked. Only a hash is kept."],
  ["Private details", "Prompts, numbers and keys travel encrypted."],
] as const;

const HOSTS = [
  ["Website and API", "Vercel", "Static pages and one Python function."],
  ["Voice agent", "LiveKit Cloud", "A long-running Python worker."],
  ["Limits", "Redis", "Counters and the do-not-call list."],
] as const;

const h2 = "display max-w-[16ch] text-[clamp(2rem,4vw,4rem)]";

export function How() {
  return (
    <div className="min-h-svh">
      <Header />
      <main>
        <div className="gutter flex flex-wrap items-end justify-between gap-x-12 gap-y-5 pt-6 pb-12 wide:pt-12 wide:pb-16">
          <h1 className="display max-w-[14ch] text-[clamp(2.75rem,6.4vw,6.5rem)]">How a call reaches the agent</h1>
          <p className="max-w-[32rem] text-[1.125rem] leading-relaxed text-muted">
            Browser and phone calls end in the same LiveKit room.
          </p>
        </div>

        <section aria-label="The two paths">
          {PATHS.map((p) => (
            <div key={p.name} className={`gutter grid gap-x-10 gap-y-6 py-10 wide:grid-cols-[14rem_1fr] wide:py-12 ${p.tone}`}>
              <h2 className="text-[1.75rem] font-semibold tracking-tight">{p.name}</h2>
              <ol className="grid gap-x-10 gap-y-7 md:grid-cols-3">
                {p.steps.map(([title, text]) => (
                  <li key={title} className="border-t-2 border-current pt-4">
                    <h3 className="text-[1.25rem] font-semibold tracking-tight">{title}</h3>
                    <p className="mt-2 max-w-[24rem] leading-relaxed">{text}</p>
                  </li>
                ))}
              </ol>
            </div>
          ))}
        </section>

        <section className="gutter py-20 wide:py-28">
          <h2 className={h2}>One reply takes {(TOTAL / 1000).toFixed(1)} seconds</h2>
          <p className="mt-5 max-w-[38rem] text-[1.0625rem] leading-relaxed text-muted">
            Measured on a test phone call. The steps overlap.
          </p>
          <dl className="mt-10 grid gap-7">
            {REPLY.map(([name, ms, why]) => (
              <div key={name} className="grid gap-x-10 gap-y-2 wide:grid-cols-[minmax(0,1fr)_26rem]">
                <dt className="flex items-center gap-4 text-[1.0625rem]">
                  <span className="h-12 shrink-0 bg-pink" style={{ width: `${(ms / 600) * 45}%` }} />
                  <span className="leading-snug font-medium">
                    {name}
                    <span className="block text-muted tabular-nums">{ms} ms</span>
                  </span>
                </dt>
                <dd className="self-center leading-relaxed text-muted">{why}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="gutter grid gap-x-16 gap-y-10 bg-sunk py-20 wide:grid-cols-2 wide:py-24">
          <h2 className={h2}>Who picked up decides what it does</h2>
          <dl className="grid content-start gap-4 text-[1.0625rem]">
            {ANSWERS.map(([who, what]) => (
              <div key={who} className="grid gap-x-6 gap-y-1 border-t border-ink/20 pt-4 sm:grid-cols-[13rem_1fr]">
                <dt className="font-semibold">{who}</dt>
                <dd className="leading-relaxed text-muted">{what}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="gutter py-20 wide:py-24">
          <h2 className={h2}>Call limits and privacy</h2>
          <dl className="mt-10 grid gap-x-12 gap-y-9 sm:grid-cols-2 wide:grid-cols-4">
            {LIMITS.map(([name, text]) => (
              <div key={name}>
                <dt className="text-[1.25rem] font-semibold tracking-tight">{name}</dt>
                <dd className="mt-2 leading-relaxed text-muted">{text}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="gutter bg-stage py-20 text-pale wide:py-24">
          <h2 className={h2}>Where it runs</h2>
          <dl className="mt-10 grid gap-5 text-[1.0625rem]">
            {HOSTS.map(([part, host, why]) => (
              <div key={part} className="grid gap-x-8 gap-y-1 border-t border-seam pt-5 md:grid-cols-[14rem_12rem_1fr]">
                <dt className="font-semibold">{part}</dt>
                <dd className="text-voice">{host}</dd>
                <dd className="max-w-[36rem] leading-relaxed text-dim">{why}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-14 flex flex-wrap items-center gap-x-7 gap-y-4">
            <Link href="/" className="action bg-pink text-white">
              Call the agent
            </Link>
            <a href="https://github.com/Sa1f27/Live-Agent" target="_blank" rel="noreferrer" className="text-link py-2">
              Read the code
            </a>
          </div>
        </section>
      </main>
    </div>
  );
}
