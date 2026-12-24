import { useState, type ComponentProps, type FormEvent } from "react";
import { hasLine, loadOwn, saveOwn, type Keys, type Line as SipLine, type Options } from "../api";
import { Header } from "../components/Header";
import { go } from "../router";

const CARRIERS = [
  ["Twilio", "Elastic SIP Trunking, Termination: the address ends in pstn.twilio.com. Add a credential list for the username and password."],
  ["Telnyx", "A SIP connection with credentials. The address is sip.telnyx.com."],
  ["Plivo", "Zentrunk, an outbound trunk: the address ends in zt.plivo.com."],
] as const;

function Field({ label, hint, id, ...rest }: { label: string; hint?: string; id: string } & ComponentProps<"input">) {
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

export function Line({ options }: { options: Options | null }) {
  const [saved, setSaved] = useState(loadOwn);
  const [line, setLine] = useState<SipLine>(saved.line);
  const [keys, setKeys] = useState<Keys>(saved.keys);
  const inUse = hasLine(saved) || Boolean(saved.keys.google_api_key || saved.keys.llm_api_key);
  const wantsLine = Boolean(line.host || line.username || line.password || line.caller_id);

  const save = (e: FormEvent) => {
    e.preventDefault();
    saveOwn({ line, keys });
    go("/");
  };
  const clear = () => {
    saveOwn(null);
    const empty = loadOwn();
    setSaved(empty);
    setLine(empty.line);
    setKeys(empty.keys);
  };
  const lineField = (name: keyof SipLine) => ({ value: line[name], onChange: (e: { target: { value: string } }) => setLine({ ...line, [name]: e.target.value.trim() }) });
  const keyField = (name: "google_api_key" | "llm_api_key") => ({ value: keys[name], onChange: (e: { target: { value: string } }) => setKeys({ ...keys, [name]: e.target.value.trim() }) });

  return (
    <div className="flex min-h-svh flex-col">
      <Header />
      <main className="gutter grid flex-1 content-start gap-x-20 gap-y-12 pt-6 pb-16 wide:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] wide:pt-12">
        <div>
          <h1 className="display text-[clamp(2.75rem,5.4vw,5.5rem)]">Use your own line</h1>
          <p className="mt-6 max-w-[32rem] text-[1.125rem] leading-relaxed text-muted">
            Bring a phone number from any carrier with SIP trunking, and the agent calls you through it. Your carrier bills the call.
          </p>
          <h2 className="mt-12 text-[1.25rem] font-semibold tracking-tight">Where to find the details</h2>
          <dl className="mt-4 grid max-w-[34rem] gap-4 text-[1rem] leading-relaxed">
            {CARRIERS.map(([name, text]) => (
              <div key={name} className="grid gap-x-5 border-t border-line pt-3 sm:grid-cols-[5rem_1fr]">
                <dt className="font-medium">{name}</dt>
                <dd className="text-muted">{text}</dd>
              </div>
            ))}
          </dl>
          <h2 className="mt-12 text-[1.25rem] font-semibold tracking-tight">What happens to them</h2>
          <p className="mt-3 max-w-[34rem] text-[1rem] leading-relaxed text-muted">
            They stay in this browser tab until you close it. Each call sends them encrypted to the agent, which uses them once. LiveKit places
            the call with them, and nothing is saved on this site. Use a password and keys you can replace.
          </p>
        </div>

        {options && !options.ownLine ? (
          <p className="text-[1.125rem] leading-relaxed">This site doesn't accept visitors' own lines. Run your own copy from the code on GitHub.</p>
        ) : (
          <form onSubmit={save} autoComplete="off" className="grid content-start gap-10">
            <fieldset className="grid gap-5">
              <legend className="mb-5 text-[1.5rem] font-semibold tracking-tight">Phone line</legend>
              <Field id="host" label="SIP address" placeholder="example.pstn.twilio.com" required={wantsLine} {...lineField("host")} />
              <Field id="caller" label="Your number at the carrier" hint="The number the call comes from." type="tel" placeholder="+49 30 901820" required={wantsLine} value={line.caller_id} onChange={(e) => setLine({ ...line, caller_id: e.target.value })} />
              <div className="grid gap-5 sm:grid-cols-2">
                <Field id="sip-user" label="Username" {...lineField("username")} />
                <Field id="sip-password" label="Password" type="password" autoComplete="new-password" {...lineField("password")} />
              </div>
            </fieldset>
            <fieldset className="grid gap-5">
              <legend className="text-[1.5rem] font-semibold tracking-tight">Model keys</legend>
              <p className="mb-5 text-[1rem] text-muted">Optional. Without them the agent uses mine.</p>
              <Field id="google" label="Gemini API key" hint="For the browser call with one model." type="password" autoComplete="new-password" {...keyField("google_api_key")} />
              <div className="grid gap-5 sm:grid-cols-[12rem_1fr]">
                <div>
                  <label htmlFor="provider" className="mb-1.5 block text-[0.9375rem] font-medium">
                    LLM provider
                  </label>
                  <select id="provider" className="field" value={keys.llm_provider} onChange={(e) => setKeys({ ...keys, llm_provider: e.target.value as Keys["llm_provider"] })}>
                    <option value="openai">OpenAI</option>
                    <option value="deepseek">DeepSeek</option>
                    <option value="groq">Groq</option>
                  </select>
                </div>
                <Field id="llm" label="LLM API key" hint="For phone calls and the browser call with three models." type="password" autoComplete="new-password" {...keyField("llm_api_key")} />
              </div>
            </fieldset>
            <div className="flex flex-wrap items-center gap-x-7 gap-y-3">
              <button className="action bg-pink text-white">Use these details</button>
              {inUse && (
                <button type="button" onClick={clear} className="text-link py-2">
                  Remove my details
                </button>
              )}
            </div>
          </form>
        )}
      </main>
    </div>
  );
}
