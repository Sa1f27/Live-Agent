import { Header } from "../components/Header";
import { Link } from "../router";

const PATHS = [
  {
    name: "Browser",
    tone: "bg-pink text-white",
    steps: [
      ["You press start", "The page asks for the microphone, then for a token to one new room."],
      ["WebRTC", "Your voice goes straight to LiveKit, encrypted, with echo cancellation from the browser."],
      ["The agent joins", "LiveKit sends the agent into the room with your prompt, and it greets you."],
    ],
  },
  {
    name: "Phone",
    tone: "bg-stage text-pale",
    steps: [
      ["You enter a number", "It is checked first: a real, ordinary number, and the call limits."],
      ["SIP", "The agent joins the room and gets ready. Then a SIP trunk makes your phone ring."],
      ["You pick up", "The agent hears who answered and speaks once you have said hello."],
    ],
  },
] as const;

const ANSWERS = [
  ["A person", "Says who it is and why it is calling, then talks."],
  ["A voicemail", "Leaves one short message and hangs up."],
  ["A call screener", "Says who is calling and waits for the person."],
  ["A phone menu", "Hangs up."],
  ["\"This number is switched off\"", "Hangs up."],
  ["Nobody speaks", "Says hello after a few seconds."],
  ["Busy, declined, no answer", "It never calls back by itself."],
] as const;

// One reply from a real test call, in ms: the line `person` prints in scripts/check_calls.py.
const TOTAL = 1195;
const REPLY = [
  ["Knows you have finished", 578, "A turn detector listens to how the sentence was said, not only to the silence after it."],
  ["The model's first word", 426, "It starts before the turn is confirmed, so part of this time is already over."],
  ["The voice's first sound", 238, "The first sentence is spoken while the rest is still being written."],
] as const;

const LIMITS = [
  ["Who can be called", "Ordinary mobile and landline numbers. Premium numbers and invalid ones are refused."],
  ["How often", "Limits for each visitor, each number and each day, and only two calls at a time."],
  ["Stop calling me", "Say it on the phone and the number is never called again. Only a keyed hash of it is kept."],
  ["Private details", "Prompts, phone numbers, SIP passwords and keys travel encrypted, for two minutes and one room."],
] as const;

const HOSTS = [
  ["Website and API", "Vercel", "Static pages and one small Python function that checks requests and hands out tokens."],
  ["Voice agent", "LiveKit Cloud", "A long-running Python worker. A call lasts minutes, longer than a web function should live."],
  ["Limits", "Redis", "Counters and the do-not-call list, shared by every copy of the API."],
] as const;

const h2 = "display max-w-[16ch] text-[clamp(2rem,4vw,4rem)]";

export function How() {
  return (
    <div className="min-h-svh">
      <Header />
      <main>
        <div className="gutter flex flex-wrap items-end justify-between gap-x-12 gap-y-5 pt-6 pb-12 wide:pt-12 wide:pb-16">
          <h1 className="display max-w-[14ch] text-[clamp(2.75rem,6.4vw,6.5rem)]">How a call reaches the agent</h1>
          <p className="max-w-[27rem] text-[1.125rem] leading-relaxed text-muted">
            One agent, two ways in. Both end in the same LiveKit room, so the agent is written once.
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
            Measured on a test phone call, from the end of the question to the first sound of the answer. The steps
            overlap, so together they add up to more.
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
          <h2 className={h2}>A box that calls any number needs rules</h2>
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
