import { X } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";

type Step = { text: string; fills?: string }; // fills: the fields of the form this step gives you
type Carrier = { name: string; console: string; steps: Step[]; note: string };

// Checked against the providers' and LiveKit's own guides in December 2026.
const CARRIERS: Carrier[] = [
  {
    name: "Twilio",
    console: "https://console.twilio.com",
    steps: [
      { text: "Buy a number that can make voice calls.", fills: "Caller number" },
      { text: "Open Elastic SIP Trunking, then Trunks, and create a trunk." },
      { text: "In its Termination tab, choose an address that ends in .pstn.twilio.com.", fills: "SIP address" },
      { text: "Under Authentication, add a credential list with a username and a password.", fills: "Username, Password" },
      { text: "Under Voice, Settings, Geo permissions, allow the countries you want to call." },
    ],
    note: "A trial account can only call numbers you have verified.",
  },
  {
    name: "Telnyx",
    console: "https://portal.telnyx.com",
    steps: [
      { text: "Buy a number that can make voice calls.", fills: "Caller number" },
      { text: "Open Voice, then SIP Trunking, and create a connection of the type Credentials.", fills: "Username, Password" },
      { text: "Create an outbound voice profile with the countries you want to call, and choose it in the connection." },
      { text: "Enter sip.telnyx.com as the address.", fills: "SIP address" },
    ],
    note: "Needs a paid account.",
  },
  {
    name: "Plivo",
    console: "https://cx.plivo.com",
    steps: [
      { text: "Buy a number that can make voice calls.", fills: "Caller number" },
      { text: "Open SIP Trunking, then Outbound Trunks, and create a trunk. Leave Secure Trunking off." },
      { text: "Under Trunk Authentication, create a credential.", fills: "Username, Password" },
      { text: "Copy the trunk's Termination SIP Domain. It ends in .zt.plivo.com.", fills: "SIP address" },
    ],
    note: "",
  },
];

// The button's name where the provider's guide gives one, and what a key costs.
export const SPEECH_KEYS = [
  { id: "deepgram", label: "Deepgram", keys: "https://console.deepgram.com" },
  { id: "cartesia", label: "Cartesia", keys: "https://play.cartesia.ai/keys" },
  { id: "fishaudio", label: "Fish Audio", keys: "https://fish.audio/app/api-keys" },
  { id: "inworld", label: "Inworld", keys: "https://platform.inworld.ai" },
];
export const speechName = (id?: string) => SPEECH_KEYS.find((s) => s.id === id)?.label;
const KEYS: Record<string, { button?: string; note: string }> = {
  gemini: { button: "Create API key", note: "Has a free tier, and works with both voice engines." },
  openai: { note: "Asks for a phone number, and may need credit first." },
  anthropic: { button: "Create key", note: "Usage is billed to your Claude Console account." },
  deepseek: { note: "Usage is paid from your balance." },
  deepgram: { button: "Create a new API key", note: "New accounts start with free credit." },
  cartesia: { note: "Has a free plan." },
  fishaudio: { note: "The API is paid from its own balance." },
  inworld: { note: "One key for hearing and speaking. Copy the Basic (Base64) version." },
};

function Steps({ steps }: { steps: Step[] }) {
  return (
    <ol className="mt-6 grid gap-5">
      {steps.map(({ text, fills }, i) => (
        <li key={text} className="grid grid-cols-[1.75rem_1fr] gap-x-3 leading-relaxed">
          <span aria-hidden className="font-semibold text-pink tabular-nums">
            {i + 1}
          </span>
          <span>
            {text}
            {fills && (
              <span className="mt-1 block text-[0.9375rem] text-muted">
                Goes into: <span className="font-medium text-ink">{fills}</span>
              </span>
            )}
          </span>
        </li>
      ))}
    </ol>
  );
}

/** A button that opens a guide beside the form, so nothing typed there is lost. */
function Guide({ label, title, children }: { label: string; title: string; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button type="button" onClick={() => dialog.current?.showModal()} className="text-link shrink-0 text-[0.9375rem]">
        {label}
      </button>
      <dialog
        ref={dialog}
        aria-label={title}
        onClick={(e) => e.target === dialog.current && dialog.current.close()}
        className="arrive my-0 mr-0 ml-auto h-dvh max-h-none w-full max-w-[34rem] bg-surface text-ink backdrop:bg-ink/60"
      >
        <div className="flex min-h-full flex-col px-6 pt-6 pb-10 sm:px-9 sm:pt-9">
          <div className="flex items-start justify-between gap-6">
            <h2 className="display text-[2.25rem]">{title}</h2>
            <button type="button" onClick={() => dialog.current?.close()} aria-label="Close" className="-mt-1.5 -mr-2.5 grid size-11 shrink-0 place-items-center rounded-lg hover:bg-sunk">
              <X className="size-6" />
            </button>
          </div>
          {children}
        </div>
      </dialog>
    </>
  );
}

const Open = ({ href, children }: { href: string; children: ReactNode }) => (
  <a href={href} target="_blank" rel="noreferrer" className="action mt-9 w-fit bg-ink text-white">
    {children}
  </a>
);

/** How to get the keys of the chosen stack. */
export function KeyGuide({ providers }: { providers: { id: string; label: string; keys: string }[] }) {
  const one = providers.length === 1 ? providers[0] : undefined;
  return (
    <Guide label={one ? "How to get a key" : "How to get the keys"} title={one ? `Get a key from ${one.label}` : "Get the keys"}>
      <Steps
        steps={[
          { text: one ? `Open the key page of ${one.label} and sign in or create an account.` : "Open the provider's key page and sign in or create an account." },
          { text: one && KEYS[one.id]?.button ? `Press "${KEYS[one.id]!.button}" and give the key a name.` : "Create a new key and give it a name." },
          { text: "Copy the key right away. Many providers show it only once.", fills: one ? `${one.label} key` : undefined },
        ]}
      />
      {one ? (
        <>
          {KEYS[one.id]?.note && <p className="mt-7 border-t border-line pt-5 leading-relaxed text-muted">{KEYS[one.id]!.note}</p>}
          <Open href={one.keys}>Open {one.label}</Open>
        </>
      ) : (
        <ul className="mt-7">
          {providers.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-6 border-t border-line py-4">
              <span>
                <span className="font-semibold">{p.label}</span>
                <span className="mt-0.5 block text-[0.9375rem] text-muted">
                  {SPEECH_KEYS.some((s) => s.id === p.id) && "Optional. "}
                  {KEYS[p.id]?.note}
                </span>
              </span>
              <a href={p.keys} target="_blank" rel="noreferrer" className="text-link shrink-0 py-2">
                Open
              </a>
            </li>
          ))}
        </ul>
      )}
    </Guide>
  );
}

export function LineGuide() {
  const [name, setName] = useState("Twilio");
  const carrier = CARRIERS.find((c) => c.name === name)!;
  return (
    <Guide label="How to get a phone line" title="Get a phone line">
      <p className="mt-4 leading-relaxed text-muted">Any carrier with SIP trunking works. These are three common ones.</p>
      <fieldset className="mt-6">
        <legend className="sr-only">Carrier</legend>
        <div className="grid grid-cols-3 gap-1 rounded-lg bg-sunk p-1">
          {CARRIERS.map((c) => (
            <label key={c.name} className="flex h-11 items-center justify-center rounded-md font-medium has-checked:bg-ink has-checked:text-white has-focus-visible:outline-2 has-focus-visible:outline-offset-2">
              <input type="radio" name="carrier" className="sr-only" checked={c.name === name} onChange={() => setName(c.name)} />
              {c.name}
            </label>
          ))}
        </div>
      </fieldset>
      <Steps steps={carrier.steps} />
      {carrier.note && <p className="mt-7 border-t border-line pt-5 leading-relaxed text-muted">{carrier.note}</p>}
      <Open href={carrier.console}>Open {carrier.name}</Open>
    </Guide>
  );
}
