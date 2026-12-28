import { useState, type ComponentProps, type FormEvent, type ReactNode } from "react";
import { checkSetup, hasAgent, hasLine, loadOwn, saveOwn, type Line, type Missing, type Options, type Own } from "../api";
import { KeyGuide, LineGuide } from "../components/Guide";
import { Header } from "../components/Header";
import { go } from "../router";

const WHY: Record<Missing, string> = {
  agent: "Add a prompt and an LLM key to start a call.",
  line: "Add a phone line to call a phone.",
  gemini: "Gemini Live needs a Gemini key. Other keys work with three models.",
};

const EXAMPLE = `You are the front desk of Spoke, a small bicycle repair shop. You help people who call with a question about a repair.

What you know:
- Open Monday to Saturday, 9 to 18. Closed on Sunday.
- A basic service costs 45 euros and takes one day. A flat tyre costs 12 euros and is done while they wait.
- You don't repair electric motors.

Greet them, ask what is wrong with the bike, and suggest a day to bring it in. If you don't know something, say that a mechanic will tell them in the shop.`;

function Field({ label, help, id, ...rest }: { label: string; help?: ReactNode; id: string } & ComponentProps<"input">) {
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between gap-4">
        <label htmlFor={id} className="text-[0.9375rem] font-medium">
          {label}
        </label>
        {help}
      </div>
      <input id={id} spellCheck={false} autoCapitalize="off" className="field" {...rest} />
    </div>
  );
}

// Two fields side by side on a tablet, one above the other in the narrow panels of a wide screen.
const PAIR = "grid gap-4 low:gap-3 sm:grid-cols-2 wide:grid-cols-1";

function Panel({ id, title, hint, tone, children }: { id: string; title: string; hint: string; tone: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className={`gutter flex flex-col gap-4 py-8 low:gap-3 low:py-4 wide:px-[clamp(1.5rem,2.6vw,3.5rem)] wide:py-7 wide:first:pl-[clamp(1.25rem,4vw,3.5rem)] wide:last:pr-[clamp(1.25rem,4vw,3.5rem)] ${tone}`}>
      <div className="mb-1 low:mb-0">
        <h2 id={id} className="text-[1.75rem] leading-tight font-semibold tracking-tight">
          {title}
        </h2>
        <p className="mt-1 text-[1rem] low:mt-0 text-[var(--hint,var(--color-muted))]">{hint}</p>
      </div>
      {children}
    </section>
  );
}

export function Setup({ options }: { options: Options | null }) {
  const [saved, setSaved] = useState(loadOwn);
  const [own, setOwn] = useState<Own>(saved);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const why = new URLSearchParams(window.location.search).get("for") as Missing | null;

  const { prompt, model, line } = own;
  const provider = options?.providers.find((p) => p.id === model.provider);
  const name = model.name || provider?.model || "";
  const needsLine = why === "line" || Boolean(line.host || line.username || line.password || line.caller_id);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    const complete = { ...own, prompt: prompt.trim(), model: { ...model, name } };
    setBusy(true);
    setError("");
    try {
      await checkSetup(complete);
      saveOwn(complete);
      go("/");
    } catch (reason) {
      setError((reason as Error).message);
      setBusy(false);
    }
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
        <div className="gutter flex flex-wrap items-center justify-between gap-x-12 gap-y-5 pt-6 pb-8 low:pt-2 low:pb-5">
          <h1 className="display text-[clamp(2.75rem,min(5vw,9svh),5.25rem)]">Set up your agent</h1>
          {why && WHY[why] && <p className="max-w-[32rem] rounded-lg bg-ink px-4 py-3 text-[1rem] leading-relaxed text-white">{WHY[why]}</p>}
        </div>

        {options && !options.ownSetup ? (
          <p className="gutter text-[1.125rem] leading-relaxed">Setup isn't available on this site.</p>
        ) : (
          <form onSubmit={(e) => void save(e)} autoComplete="off" className="flex flex-1 flex-col">
            {/* One panel for each thing the agent needs. The phone is dark here as on the start page. */}
            <div className="grid flex-1 wide:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)_minmax(0,1fr)]">
              <Panel id="prompt-title" title="Prompt" hint="What the agent knows and says." tone="bg-surface">
                <div className="flex flex-1 flex-col">
                  <div className="mb-1.5 flex items-baseline justify-between gap-4">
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

              <Panel id="model-title" title="AI model" hint="One LLM key. Speech is included." tone="bg-sunk">
                <div className={PAIR}>
                  <div>
                    <label htmlFor="provider" className="mb-1.5 block text-[0.9375rem] font-medium">
                      Provider
                    </label>
                    <select id="provider" className="field" value={model.provider} onChange={(e) => setOwn({ ...own, model: { provider: e.target.value, name: "", api_key: "" } })}>
                      {options?.providers.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <Field id="model" label="Model" required value={model.name || provider?.model || ""} onChange={(e) => setOwn({ ...own, model: { ...model, name: e.target.value.trim() } })} />
                </div>
                <Field
                  id="key"
                  label="API key"
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={8}
                  value={model.api_key}
                  onChange={(e) => setOwn({ ...own, model: { ...model, api_key: e.target.value.trim() } })}
                  help={provider && <KeyGuide provider={provider} />}
                />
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

            <div className="gutter flex flex-wrap items-center justify-between gap-x-12 gap-y-5 py-6 low:py-3">
              {error ? (
                <p role="alert" className="arrive max-w-[46rem] rounded-lg bg-ink px-4 py-3 text-[1rem] leading-relaxed text-white">
                  {error}
                </p>
              ) : (
                <p className="max-w-[46rem] text-[0.9375rem] leading-relaxed text-muted">
                  Your details stay in this browser tab and travel encrypted for each call. Nothing is saved or recorded. You pay your LLM provider and carrier, and calls end after{" "}
                  {Math.round((options?.seconds ?? 300) / 60)} minutes.
                </p>
              )}
              <div className="flex flex-wrap items-center gap-x-7 gap-y-3">
                {(hasAgent(saved) || hasLine(saved)) && (
                  <button type="button" onClick={clear} className="text-link py-2">
                    Remove my details
                  </button>
                )}
                <button disabled={busy || !options} className="action min-w-40 bg-pink text-white">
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
