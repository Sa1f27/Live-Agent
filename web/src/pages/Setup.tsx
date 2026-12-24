import { useState, type ComponentProps, type FormEvent, type ReactNode } from "react";
import { checkSetup, hasAgent, hasLine, loadOwn, saveOwn, type Line, type Missing, type Options, type Own } from "../api";
import { Header } from "../components/Header";
import { go } from "../router";

const WHY: Record<Missing, string> = {
  agent: "Before the first call, write a prompt and add an LLM key.",
  line: "To be called on your phone, add your phone line.",
  gemini: "One model runs on Gemini Live, so it needs a Gemini key. With any other key, choose three models.",
};

const EXAMPLE = `You are the front desk of Spoke, a small bicycle repair shop. You help people who call with a question about a repair.

What you know:
- Open Monday to Saturday, 9 to 18. Closed on Sunday.
- A basic service costs 45 euros and takes one day. A flat tyre costs 12 euros and is done while they wait.
- You don't repair electric motors.

Greet them, ask what is wrong with the bike, and suggest a day to bring it in. If you don't know something, say that a mechanic will tell them in the shop.`;

const CARRIERS = [
  ["Twilio", "Elastic SIP Trunking, Termination: the address ends in pstn.twilio.com. The username and password come from a credential list, not from your API keys."],
  ["Telnyx", "A SIP connection with credentials. The address is sip.telnyx.com."],
  ["Plivo", "Zentrunk, an outbound trunk: the address ends in zt.plivo.com."],
] as const;

function Field({ label, hint, id, ...rest }: { label: string; hint?: ReactNode; id: string } & ComponentProps<"input">) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-[0.9375rem] font-medium">
        {label}
      </label>
      <input id={id} aria-describedby={hint ? `${id}-hint` : undefined} spellCheck={false} autoCapitalize="off" className="field" {...rest} />
      {hint && (
        <p id={`${id}-hint`} className="mt-1.5 text-[0.875rem] text-muted">
          {hint}
        </p>
      )}
    </div>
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
    <div className="flex min-h-svh flex-col">
      <Header />
      <main className="gutter grid flex-1 content-start gap-x-20 gap-y-12 pt-6 pb-16 wide:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] wide:pt-12">
        <div>
          <h1 className="display text-[clamp(2.75rem,5.4vw,5.5rem)]">Set up your agent</h1>
          <p className="mt-6 max-w-[32rem] text-[1.125rem] leading-relaxed text-muted">
            Your prompt decides who it is. Your LLM key lets it think, and your phone line lets it call you.
          </p>
          {why && WHY[why] && <p className="mt-6 max-w-[32rem] rounded-lg bg-ink px-4 py-3 text-[1rem] leading-relaxed text-white">{WHY[why]}</p>}
        </div>

        {options && !options.ownSetup ? (
          <p className="text-[1.125rem] leading-relaxed">This site doesn't accept visitors' own details yet. Run your own copy from the code on GitHub.</p>
        ) : (
          <form onSubmit={(e) => void save(e)} autoComplete="off" className="grid content-start gap-12 wide:row-span-2">
            <fieldset>
              <legend className="text-[1.5rem] font-semibold tracking-tight">Prompt</legend>
              <div className="mt-4 mb-1.5 flex items-baseline justify-between gap-4">
                <label htmlFor="prompt" className="text-[0.9375rem] font-medium">
                  Who is the agent, and what should it do?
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
                aria-describedby="prompt-hint"
                className="field h-64 resize-y py-3 leading-relaxed"
              />
              <p id="prompt-hint" className="mt-1.5 text-[0.875rem] text-muted">
                On the phone it always opens by saying that it is an AI, whatever the prompt says.
              </p>
            </fieldset>

            <fieldset className="grid gap-5">
              <legend className="mb-4 text-[1.5rem] font-semibold tracking-tight">AI model</legend>
              <div className="grid gap-5 sm:grid-cols-2">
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
                <Field id="model" label="Model" required hint="A quick one suits a call best." value={model.name || provider?.model || ""} onChange={(e) => setOwn({ ...own, model: { ...model, name: e.target.value.trim() } })} />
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
                hint={
                  provider && (
                    <a href={provider.keys} target="_blank" rel="noreferrer" className="text-link">
                      Get a key from {provider.label}
                    </a>
                  )
                }
              />
            </fieldset>

            <fieldset className="grid gap-5">
              <legend className="text-[1.5rem] font-semibold tracking-tight">Phone line</legend>
              <p className="mb-1 text-[1rem] text-muted">Only for calls to your phone. In the browser the agent works without it.</p>
              <Field id="host" label="SIP address" placeholder="example.pstn.twilio.com" required={needsLine} {...lineField("host")} />
              <Field id="caller" label="Your number at the carrier" hint="The number the call comes from." type="tel" placeholder="+49 30 901820" required={needsLine} {...lineField("caller_id")} />
              <div className="grid gap-5 sm:grid-cols-2">
                <Field id="sip-user" label="Username" {...lineField("username")} />
                <Field id="sip-password" label="Password" type="password" autoComplete="new-password" {...lineField("password")} />
              </div>
            </fieldset>

            <div className="grid gap-5">
              {error && (
                <p role="alert" className="arrive rounded-lg bg-ink px-4 py-3 text-[1rem] leading-relaxed text-white">
                  {error}
                </p>
              )}
              <div className="flex flex-wrap items-center gap-x-7 gap-y-3">
                <button disabled={busy || !options} className="action bg-pink text-white">
                  {busy ? "Checking the key" : "Save and choose a call"}
                </button>
                {(hasAgent(saved) || hasLine(saved)) && (
                  <button type="button" onClick={clear} className="text-link py-2">
                    Remove my details
                  </button>
                )}
              </div>
            </div>
          </form>
        )}

        <div className="wide:col-start-1">
          <h2 className="text-[1.25rem] font-semibold tracking-tight">Where to find the phone line details</h2>
          <dl className="mt-4 grid max-w-[34rem] gap-4 text-[1rem] leading-relaxed">
            {CARRIERS.map(([carrier, text]) => (
              <div key={carrier} className="grid gap-x-5 border-t border-line pt-3 sm:grid-cols-[5rem_1fr]">
                <dt className="font-medium">{carrier}</dt>
                <dd className="text-muted">{text}</dd>
              </div>
            ))}
          </dl>
          <h2 className="mt-12 text-[1.25rem] font-semibold tracking-tight">What happens to your details</h2>
          <p className="mt-3 max-w-[34rem] text-[1rem] leading-relaxed text-muted">
            They stay in this browser tab until you close it. Each call sends them encrypted to the agent, which uses them once. This site
            doesn't save them, and keeps no copy of what was said. Use a key and a password you can replace.
          </p>
          <h2 className="mt-12 text-[1.25rem] font-semibold tracking-tight">Who pays</h2>
          <p className="mt-3 max-w-[34rem] text-[1rem] leading-relaxed text-muted">
            Your LLM provider and your carrier bill you as usual. Speech recognition and the voice are on this site, so a call ends after{" "}
            {Math.round((options?.seconds ?? 300) / 60)} minutes.
          </p>
        </div>
      </main>
    </div>
  );
}
