import { Mic, Phone } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { hasAgent, hasLine, llmOf, loadOwn, missing, type Engine, type Options, type Own } from "../api";
import type { Channel } from "../call/useCall";
import { SPEECH_KEYS, speechName } from "../components/Guide";
import { Header } from "../components/Header";
import { Link } from "../router";


/** The two engines in the visitor's own terms: which models would answer, or what is missing. */
function engines(options: Options | null, own: Own): { id: Engine; name: string; what: string }[] {
  const ready = options && hasAgent(own);
  const llm = ready ? llmOf(own, "cascade", options) : null;
  const stack = options?.providers.find((p) => p.id === llm);
  return [
    { id: "realtime", name: "One model", what: ready && !own.keys.gemini ? "Gemini Live. Add a Gemini key." : "Gemini Live, speech to speech." },
    { id: "cascade", name: "Three models", what: stack ? `${speechName(stack.hears)}, ${stack.label} and ${speechName(stack.speaks)}.` : "Speech to text, an LLM and a voice." },
  ];
}

const regions = new Intl.DisplayNames(["en"], { type: "region" });

/** One voice across both halves of the page: it is the same agent on either side. */
function Voice() {
  const bars = Array.from({ length: 96 }, (_, i) => {
    const phrase = Math.abs(Math.sin(i * 0.21) * Math.sin(i * 0.067 + 0.6));
    return 0.08 + phrase * (0.55 + 0.45 * Math.abs(Math.sin(i * 1.9)));
  });
  return (
    <div aria-hidden className="pointer-events-none flex h-24 items-center justify-between overflow-hidden max-lg:bg-linear-to-b max-lg:from-pink max-lg:from-50% max-lg:to-stage max-lg:to-50% lg:z-10 lg:col-span-2 lg:col-start-1 lg:row-start-2 lg:h-full lg:max-h-56 lg:self-center lg:py-4 low:py-2">
      {bars.map((h, i) => (
        <span
          key={i}
          className={`swell w-[0.4%] min-w-[3px] shrink-0 rounded-full bg-white ${i % 2 ? "max-lg:hidden" : ""}`}
          style={{ height: `${h * 100}%`, animationDelay: `${-((i * 0.37) % 2.6)}s` }}
        />
      ))}
    </div>
  );
}

function Notice({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="arrive max-w-[30rem] rounded-lg bg-white px-4 py-3 text-[0.9375rem] font-medium text-ink">
      {children}
    </p>
  );
}

function Browser({ trial, choices, engine, busy, disabled, error, onStart }: { trial?: number; choices: ReturnType<typeof engines>; engine: Engine; busy: boolean; disabled: boolean; error?: string; onStart: (e: Engine) => void }) {
  const [choice, setChoice] = useState<Engine | null>(null);
  const selected = choice ?? engine;
  return (
    <section aria-labelledby="browser" className="gutter grid gap-9 bg-pink pt-8 pb-4 text-white lg:col-start-1 lg:row-span-3 lg:row-start-1 lg:grid-rows-subgrid lg:gap-0 lg:py-10 low:py-6">
      <div>
        <h2 id="browser" className="display text-[clamp(2.25rem,min(4.2vw,8svh),4.25rem)]">
          In your browser
        </h2>
        <p className="mt-4 max-w-[26rem] text-[1.0625rem] leading-relaxed">{trial ? `Talk to Huzaifah's agent for up to ${trial} minutes, no key needed. He gets a short summary by email.` : "Talk through your microphone."}</p>
      </div>
      <div className="grid content-end gap-5 lg:row-start-3">
        {error && <Notice>{error}</Notice>}
        <fieldset disabled={disabled}>
          <legend className="text-[0.9375rem] font-medium">Voice engine</legend>
          <div className="mt-2.5 grid max-w-[34rem] gap-2.5 sm:grid-cols-2">
            {choices.map((e) => (
              <label
                key={e.id}
                className="rounded-lg border border-white/45 px-4 py-3 transition-colors has-checked:border-white has-checked:bg-white has-checked:text-ink has-focus-visible:outline-2 has-focus-visible:outline-offset-3"
              >
                <input type="radio" name="engine" className="sr-only" checked={selected === e.id} onChange={() => setChoice(e.id)} />
                <span className="font-semibold">{e.name}</span>
                <span className="mt-0.5 block text-[0.875rem] leading-snug">{e.what}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <button onClick={() => onStart(selected)} disabled={disabled} className="action w-full max-w-[34rem] bg-ink text-white sm:w-fit sm:min-w-56">
          <Mic className="size-5" /> {busy ? "Connecting" : "Start talking"}
        </button>
      </div>
    </section>
  );
}

type PhoneProps = {
  options: Options | null;
  busy: boolean;
  disabled: boolean;
  error?: string;
  number: string | null;
  onNumber: (n: string) => void;
  onCall: (n: string) => void;
};

function PhoneCall({ options, busy, disabled, error, number, onNumber, onCall }: PhoneProps) {
  const own = loadOwn();
  const needsSetup = Boolean(options && missing(options, own, "phone"));
  const [consent, setConsent] = useState(false);
  // Start with the visitor's own country code where the line can call it.
  const region = navigator.language.split("-")[1];
  const dial = options?.countries.find((c) => c.code === region)?.dial;
  const value = number ?? (dial ? `+${dial} ` : "");
  const places = options?.countries.map((c) => regions.of(c.code) ?? c.code).join(", ");

  const submit = (e: FormEvent) => {
    e.preventDefault();
    onCall(value);
  };

  return (
    <section aria-labelledby="phone" className="gutter grid gap-9 bg-stage pt-4 pb-10 text-pale lg:col-start-2 lg:row-span-3 lg:row-start-1 lg:grid-rows-subgrid lg:gap-0 lg:py-10 low:py-6">
      <div>
        <h2 id="phone" className="display text-[clamp(2.25rem,min(4.2vw,8svh),4.25rem)]">
          On your phone
        </h2>
        <p className="mt-4 max-w-[26rem] text-[1.0625rem] leading-relaxed text-dim">
          Detects voicemail, IVR and call screeners.
        </p>
      </div>
      {/* Without a setup the button leads to it first, so the form must not insist on a number yet. */}
      <form onSubmit={submit} noValidate={needsSetup} className="grid max-w-[34rem] content-end gap-4 lg:row-start-3">
        {error && <Notice>{error}</Notice>}
        <div>
          <label htmlFor="number" className="text-[0.9375rem] font-medium">
            Phone number
          </label>
          <input
            id="number"
            type="tel"
            autoComplete="tel"
            required
            disabled={disabled}
            value={value}
            onChange={(e) => onNumber(e.target.value)}
            placeholder="+49 151 23456789"
            aria-describedby="number-hint"
            className="mt-2.5 h-14 w-full rounded-lg border border-dim/60 bg-transparent px-4 text-[1.375rem] tracking-tight tabular-nums outline-none placeholder:text-dim/60 focus:border-pale"
          />
          <p id="number-hint" className="mt-2 text-[0.875rem] leading-relaxed text-dim">
            {hasLine(own) ? (
              <>
                Calls from your own line, {own.line.caller_id}.{" "}
                <Link href="/setup" className="text-link">
                  Change it
                </Link>
              </>
            ) : options?.sharedLine ? (
              <>Works in {places}.</>
            ) : (
              <>Calls go through your own SIP line.</>
            )}
          </p>
        </div>
        <label className="flex items-start gap-3 text-[0.9375rem] leading-snug">
          <input type="checkbox" required checked={consent} disabled={disabled} onChange={(e) => setConsent(e.target.checked)} className="tick mt-px" />
          The owner of this number agrees to a call from an AI agent.
        </label>
        <button disabled={disabled} className="action w-full bg-pale text-ink sm:w-fit sm:min-w-56">
          <Phone className="size-5" /> {busy ? "Placing the call" : "Call me"}
        </button>
      </form>
    </section>
  );
}

type Props = {
  options: Options | null;
  starting: Channel | null;
  error: { channel: Channel; text: string } | null;
  number: string | null;
  onNumber: (number: string) => void;
  onBrowser: (engine: Engine) => void;
  onPhone: (number: string) => void;
};

export function Start({ options, starting, error, number, onNumber, onBrowser, onPhone }: Props) {
  const own = loadOwn();
  const ready = hasAgent(own);
  const trial = !ready && options?.trial;
  const realtime = ready ? own.engine === "realtime" : options?.engine !== "cascade";
  const added = [...(options?.providers ?? []).map((p) => [p.id, p.label]), ...SPEECH_KEYS.map((s) => [s.id, s.label])]
    .filter(([id]) => own.keys[id!])
    .map(([, name]) => name)
    .join(", ");
  const errorFor = (channel: Channel) => (error?.channel === channel ? error.text : undefined);
  return (
    <div className="flex min-h-svh flex-col">
      <Header />
      <main className="flex flex-1 flex-col">
        <div className="gutter flex flex-wrap items-end justify-between gap-x-12 gap-y-3 lg:flex-nowrap pt-4 pb-7 lg:pt-6 lg:pb-9 low:pt-2 low:pb-5">
          <h1 className="display text-[clamp(2.75rem,min(5vw,9svh),5.25rem)]">Call your own voice agent</h1>
          <p className="max-w-[27rem] text-[1.0625rem] lg:shrink-0 leading-relaxed text-muted">
            {ready ? `Your agent is ready. Keys added: ${added}.` : "Your prompt, your LLM key, your phone line."}
            <span className="block">
              {ready ? (
                <Link href="/setup" className="text-link text-ink">
                  Change the setup
                </Link>
              ) : trial ? (
                <Link href="/setup" className="text-link text-ink">
                  Set up your agent
                </Link>
              ) : (
                <>
                  No key?{" "}
                  <a href="https://huzaifah-dev.vercel.app/voice" className="text-link text-ink">
                    Talk to Huzaifah's agent
                  </a>
                </>
              )}
            </span>
          </p>
        </div>
        <div className="grid flex-1 lg:grid-cols-2 lg:grid-rows-[auto_minmax(5rem,1fr)_auto] low:grid-rows-[auto_minmax(2.5rem,1fr)_auto]">
          <Browser
            trial={trial ? Math.round(options.seconds / 60) : undefined}
            choices={engines(options, own)}
            engine={realtime ? "realtime" : "cascade"}
            busy={starting === "web"}
            disabled={starting !== null || !options}
            error={errorFor("web")}
            onStart={onBrowser}
          />
          <Voice />
          <PhoneCall options={options} busy={starting === "phone"} disabled={starting !== null || !options} error={errorFor("phone")} number={number} onNumber={onNumber} onCall={onPhone} />
        </div>
      </main>
    </div>
  );
}
