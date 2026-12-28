export type Engine = "realtime" | "cascade";
export type Provider = { id: string; label: string; model: string; keys: string; hears: string; speaks: string }; // an LLM and the two ends of its stack
export type Options = {
  openAccess: boolean; // anyone may use the site's own agent, keys and number
  trial?: boolean; // a prompt can be tried in the browser without a key, with limits
  sharedLine: boolean; // the site has a phone number for visitors
  ownSetup: boolean; // visitors may bring their own prompt, LLM key and phone line
  countries: { code: string; dial: number }[];
  providers: Provider[];
  engine: Engine | "text";
  seconds: number;
};
export type Session = { serverUrl: string; token: string };
export type Line = { host: string; username: string; password: string; caller_id: string };
/** What a visitor brings. Keys and model names are kept per provider, so trying another stack loses nothing. */
export type Own = { prompt: string; engine: Engine; provider: string; names: Record<string, string>; keys: Record<string, string>; line: Line };

const EMPTY: Own = {
  prompt: "",
  engine: "realtime",
  provider: "gemini", // the LLM of the three models
  names: {},
  keys: {},
  line: { host: "", username: "", password: "", caller_id: "" },
};

// A visitor's own details live in this tab only: sessionStorage is gone when the tab closes.
const KEY = "setup";
export function loadOwn(): Own {
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY) ?? "{}") as Partial<Own>;
    return { ...EMPTY, ...saved, line: { ...EMPTY.line, ...saved.line } };
  } catch {
    return EMPTY;
  }
}
export function saveOwn(own: Own | null) {
  if (own) sessionStorage.setItem(KEY, JSON.stringify(own));
  else sessionStorage.removeItem(KEY);
}
export const hasLine = ({ line }: Own) => Boolean(line.host && line.caller_id);

/** The LLM provider a call would use: Gemini for the single model, else the chosen one, else any with a key. */
export function llmOf({ keys, provider }: Own, engine: Engine, { providers }: Options): string | null {
  if (engine === "realtime") return keys.gemini ? "gemini" : null;
  return keys[provider] ? provider : (providers.find((p) => keys[p.id])?.id ?? null);
}
export const hasAgent = (own: Own) => Boolean(own.prompt && Object.keys(own.keys).some((k) => own.keys[k] && !SPEECH.includes(k)));

export const SPEECH = ["deepgram", "cartesia", "fishaudio", "inworld"];

/** What a call still needs before it can start; the setup page asks for exactly that. */
export type Missing = "agent" | "line" | "gemini";
export function missing(options: Options, own: Own, call: Engine | "phone"): Missing | null {
  if (!hasAgent(own)) {
    if (!options.openAccess) return "agent";
  } else if (!llmOf(own, call === "realtime" ? call : "cascade", options)) return "gemini";
  if (call === "phone") return hasLine(own) || options.sharedLine ? null : "line";
  return null;
}

async function request<T>(path: string, body?: object): Promise<T> {
  const res = await fetch(path, body && { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (res.ok) return data as T;
  throw new Error(typeof data.detail === "string" ? data.detail : "That didn't work. Check what you entered and try again.");
}

function setup(own: Own, engine: Engine, options: Options) {
  const provider = hasAgent(own) && llmOf(own, engine, options);
  if (!provider) return undefined;
  const stack = options.providers.find((p) => p.id === provider);
  const speech = stack && Object.fromEntries([stack.hears, stack.speaks].filter((id) => own.keys[id]).map((id) => [id, own.keys[id]]));
  return {
    prompt: own.prompt,
    model: { provider, name: own.names[provider] || stack?.model, api_key: own.keys[provider] },
    speech: engine === "cascade" && speech && Object.keys(speech).length ? speech : undefined,
  };
}
export const getOptions = () => request<Options>("/api/options");
export const checkSetup = (own: Own, options: Options) => request<{ ok: boolean }>("/api/check", setup(own, own.engine, options));
export const startSession = (engine: Engine, own: Own, options: Options) => request<Session>("/api/session", { engine, setup: setup(own, engine, options) });
export const startTrial = (prompt: string) => request<Session>("/api/session", { trial: prompt });
// The phone always runs three models: telling a person from a voicemail needs the words.
export const startCall = (number: string, own: Own, options: Options) =>
  request<Session>("/api/call", { number, consent: true, setup: setup(own, "cascade", options), line: hasLine(own) ? own.line : undefined });
