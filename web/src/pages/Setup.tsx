import { Check } from "lucide-react";
import { useRef, useState, type ComponentProps, type FormEvent, type ReactNode } from "react";
import { checkSetup, hasAgent, hasLine, loadOwn, saveOwn, type Engine, type Line, type Missing, type Options, type Own } from "../api";
import { KeyGuide, LineGuide, SPEECH_KEYS, speechName } from "../components/Guide";
import { Header } from "../components/Header";
import { Select, type Choice } from "../components/Select";
import { go } from "../router";

const WHY: Record<Missing, string> = {
  agent: "Add a prompt and an LLM key to start a call.",
  line: "Add a phone line to call a phone.",
  gemini: "Gemini Live needs a Gemini key.",
};

const EXAMPLE = `You are the front desk of Spoke, a small bicycle repair shop. You help people who call with a question about a repair.

What you know:
- Open Monday to Saturday, 9 to 18. Closed on Sunday.
- A basic service costs 45 euros and takes one day. A flat tyre costs 12 euros and is done while they wait.
- You don't repair electric motors.

Greet them, ask what is wrong with the bike, and suggest a day to bring it in. If you don't know something, say that a mechanic will tell them in the shop.`;

/** `saved`: the value this tab already keeps, so a visitor can tell which key is in there. */
function Field({ label, help, id, saved, ...rest }: { label: string; help?: ReactNode; id: string; saved?: string } & ComponentProps<"input">) {
  const kept = Boolean(saved) && saved === rest.value;
  return (
    <div>
      <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-4">
        <label htmlFor={id} className="text-[0.9375rem] font-medium">
          {label}
        </label>
        {help}
      </div>
      <div className="relative">
        <input id={id} spellCheck={false} autoCapitalize="off" className={`field ${kept ? "pr-20" : ""}`} aria-describedby={kept ? `${id}-kept` : undefined} {...rest} />
        {kept && (
          <span id={`${id}-kept`} title="Added in this tab" className="pointer-events-none absolute inset-y-px right-px flex items-center gap-1 rounded-r-lg bg-surface pr-3 pl-1.5 text-[0.8125rem] text-muted">
            <span className="sr-only">Added, ends in </span>
            {saved!.slice(-4)}
            <Check className="size-4 text-ink" />
          </span>
        )}
      </div>
    </div>
  );
}

// Two fields side by side on a tablet, one above the other in the narrow panels of a wide screen.
const PAIR = "grid gap-4 low:gap-3 sm:grid-cols-2 wide:grid-cols-1";

function Panel({ id, title, hint, tone, children }: { id: string; title: string; hint: string; tone: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className={`gutter flex flex-col gap-4 py-8 low:gap-2.5 low:py-3 wide:px-[clamp(1.5rem,2.6vw,3.5rem)] wide:py-7 wide:max-xl:py-4 low:py-3 wide:first:pl-[clamp(1.25rem,4vw,3.5rem)] wide:last:pr-[clamp(1.25rem,4vw,3.5rem)] ${tone}`}>
      <div className="mb-1 low:mb-0 low:flex low:flex-wrap low:items-baseline low:gap-x-3">
        <h2 id={id} className="text-[1.75rem] leading-tight font-semibold tracking-tight">
          {title}
        </h2>
        <p className="mt-1 text-[1rem] low:mt-0 text-[var(--hint,var(--color-muted))]">{hint}</p>
      </div>
      {children}
    </section>
  );
}

type Props = { options: Options | null; starting: boolean; problem?: string; onTrial: (prompt: string) => void };

export function Setup({ options, starting, problem, onTrial }: Props) {
  const instructions = useRef<HTMLTextAreaElement>(null);
  const [saved, setSaved] = useState(loadOwn);
  const query = new URLSearchParams(window.location.search);
  const why = query.get("for") as Missing | null;
  const [own, setOwn] = useState<Own>(() => ({ ...saved, engine: (query.get("engine") as Engine | null) ?? saved.engine }));
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState("");
  const error = wrong || problem;

  const { prompt, engine, keys, line } = own;
  const providers = options?.providers ?? [];
  const single = engine === "realtime";
  const llm = providers.find((p) => p.id === (single ? "gemini" : own.provider));
  const needsLine = why === "line" || Boolean(line.host || line.username || line.password || line.caller_id);

  const speech = SPEECH_KEYS.filter((s) => s.id === llm?.hears || s.id === llm?.speaks);

  // A stack is an engine and, for three models, the LLM with the two speech models around it.
  const added = (id: string) => (saved.keys[id] ? "Key added" : undefined);
  const stacks: Choice[] = [
    { value: "realtime", label: "Gemini Live", group: "One model", note: added("gemini") },
    ...providers.map((p) => ({ value: p.id, label: `${speechName(p.hears)} + ${p.label.split(" ").at(-1)} + ${speechName(p.speaks)}`, group: "Three models", note: added(p.id) })),
  ];
  const chooseStack = (value: string) => setOwn(value === "realtime" ? { ...own, engine: "realtime" } : { ...own, engine: "cascade", provider: value });
  const keyField = (id: string) => ({
    type: "password",
    autoComplete: "new-password",
    minLength: 8,
    value: keys[id] ?? "",
    saved: saved.keys[id],
    onChange: (e: { target: { value: string } }) => setOwn({ ...own, keys: { ...keys, [id]: e.target.value.trim() } }),
  });

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!options) return;
    const complete = { ...own, prompt: prompt.trim() };
    setBusy(true);
    setWrong("");
    try {
      await checkSetup(complete, options);
      saveOwn(complete);
      go("/");
    } catch (reason) {
      setWrong((reason as Error).message);
      setBusy(false);
    }
  };
  // The prompt is kept in this tab, so it is still here after the call.
  const tryOut = () => {
    if (!instructions.current?.reportValidity()) return;
    setWrong("");
    saveOwn({ ...saved, prompt: prompt.trim() });
    onTrial(prompt.trim());
  };
  const clear = () => {
    saveOwn(null);
    setSaved(loadOwn());
    setOwn(loadOwn());
  };
  const lineField = (field: keyof Line) => ({
    value: line[field],
    onChange: (e: { target: { value: string } }) => setOwn({ ...own, line: { ...line, [field]: field === "caller_id" ? e.target.value : e.target.value.trim() } }),
  });

  return (
    <div data-first className="flex min-h-svh flex-col">
      <Header />
      <main className="flex flex-1 flex-col">
        <div className="gutter flex flex-wrap items-center justify-between gap-x-12 gap-y-5 pt-6 pb-8 low:pt-1 low:pb-4">
          <h1 className="display text-[clamp(2.75rem,min(5vw,9svh),5.25rem)]">Set up your agent</h1>
          {why && WHY[why] && <p className="max-w-[32rem] rounded-lg bg-ink px-4 py-3 text-[1rem] leading-relaxed text-white">{WHY[why]}</p>}
        </div>

        {options && !options.ownSetup ? (
          <p className="gutter text-[1.125rem] leading-relaxed">Setup isn't available on this site.</p>
        ) : (
          <form onSubmit={(e) => void save(e)} autoComplete="off" className="flex flex-1 flex-col">
            {/* One panel for each thing the agent needs. The phone is dark here as on the start page. */}
            <div className="grid flex-1 grid-cols-[minmax(0,1fr)] wide:grid-cols-[minmax(0,1.1fr)_minmax(0,1.15fr)_minmax(0,1fr)]">
              <Panel id="prompt-title" title="Prompt" hint="What the agent knows and says." tone="bg-surface">
                <div className="flex flex-1 flex-col">
                  <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-4">
                    <label htmlFor="prompt" className="text-[0.9375rem] font-medium">
                      Instructions
                    </label>
                    {!prompt && (
                      <button type="button" onClick={() => setOwn({ ...own, prompt: EXAMPLE })} className="text-link shrink-0 text-[0.9375rem]">
                        Use an example
                      </button>
                    )}
                  </div>
                  <textarea
                    ref={instructions}
                    id="prompt"
                    required
                    minLength={10}
                    maxLength={8000}
                    value={prompt}
                    onChange={(e) => setOwn({ ...own, prompt: e.target.value })}
                    aria-describedby="prompt-note"
                    className="field h-64 resize-y py-3 leading-relaxed wide:h-auto wide:min-h-40 wide:flex-1 wide:resize-none"
                  />
                  <p id="prompt-note" className="mt-2 text-[0.875rem] text-muted">
                    On the phone, the agent always says that it is an AI.
                  </p>
                </div>
              </Panel>

              <Panel id="model-title" title="AI model" hint="Choose a stack and add its keys." tone="bg-sunk">
                <div>
                  <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-4">
                    <label htmlFor="stack" className="text-[0.9375rem] font-medium">
                      Stack
                    </label>
                    {llm && <KeyGuide providers={single ? [llm] : [llm, ...speech]} />}
                  </div>
                  <Select id="stack" value={single ? "realtime" : own.provider} choices={stacks} onChange={chooseStack} />
                </div>
                {single ? (
                  <>
                    <Field id="key" label="Google Gemini key" required {...keyField("gemini")} />
                    <p className="text-[0.9375rem] leading-relaxed text-muted">Gemini Live hears, thinks and speaks, so one key is enough.</p>
                  </>
                ) : (
                  llm && (
                    <>
                      <div className="grid gap-4 min-[24rem]:grid-cols-2 low:gap-3">
                        <Field id="model" label="LLM" required value={own.names[llm.id] ?? llm.model} onChange={(e) => setOwn({ ...own, names: { ...own.names, [llm.id]: e.target.value.trim() } })} />
                        <Field key={llm.id} id="key" label={`${llm.label.split(" ").at(-1)} key`} required {...keyField(llm.id)} />
                      </div>
                      <div className={`grid gap-4 low:gap-3 ${speech.length > 1 ? "min-[24rem]:grid-cols-2" : ""}`}>
                        {speech.map((p) => (
                          <Field key={p.id} id={p.id} label={`${p.label} key`} placeholder="Optional" {...keyField(p.id)} />
                        ))}
                      </div>
                      <p className="text-[0.875rem] leading-snug text-muted">Without speech keys, this site's own credit is used while it lasts.</p>
                    </>
                  )
                )}
              </Panel>

              <Panel id="line-title" title="Phone line" hint="Optional, only for phone calls." tone="bg-stage text-pale [--hint:var(--color-dim)] [&_.field:focus]:outline-2 [&_.field:focus]:outline-offset-2 [&_.field:focus]:outline-voice">
                <div className={PAIR}>
                  <Field id="host" label="SIP address" placeholder="example.pstn.twilio.com" required={needsLine} help={<LineGuide />} {...lineField("host")} />
                  <Field id="caller" label="Caller number" type="tel" placeholder="+49 30 901820" required={needsLine} {...lineField("caller_id")} />
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field id="sip-user" label="Username" {...lineField("username")} />
                  <Field id="sip-password" label="Password" type="password" autoComplete="new-password" {...lineField("password")} />
                </div>
              </Panel>
            </div>

            <div className="gutter flex flex-wrap items-center justify-between gap-x-12 gap-y-5 py-6 wide:max-xl:py-4 low:py-3">
              {error ? (
                <p role="alert" className="arrive max-w-[46rem] rounded-lg bg-ink px-4 py-3 text-[1rem] leading-relaxed text-white">
                  {error}
                </p>
              ) : (
                <p className="max-w-[46rem] text-[0.9375rem] leading-relaxed text-muted">
                  Your details stay in this browser tab and travel encrypted for each call. Nothing is recorded. You pay your LLM provider and carrier, and calls end after{" "}
                  {Math.round((options?.seconds ?? 300) / 60)} minutes.
                </p>
              )}
              <div className="flex flex-wrap items-center gap-x-7 gap-y-3">
                {(hasAgent(saved) || hasLine(saved)) && (
                  <button type="button" onClick={clear} className="text-link py-2">
                    Remove my details
                  </button>
                )}
                {options?.trial && !hasAgent(saved) && (
                  <button type="button" onClick={tryOut} disabled={busy || starting} title={`One browser call, up to ${Math.round(options.seconds / 60)} minutes`} className="action border border-ink">
                    {starting ? "Connecting" : "Try without a key"}
                  </button>
                )}
                <button disabled={busy || starting || !options} className="action min-w-40 bg-pink text-white">
                  {busy ? "Checking the key" : "Save"}
                </button>
              </div>
            </div>
          </form>
        )}
      </main>
    </div>
  );
}
