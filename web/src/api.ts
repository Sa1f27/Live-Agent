export type Engine = "realtime" | "cascade";
export type Provider = { id: string; label: string; model: string; keys: string };
export type Options = {
  openAccess: boolean; // anyone may use the site's own agent, keys and number
  sharedLine: boolean; // the site has a phone number for visitors
  ownSetup: boolean; // visitors may bring their own prompt, LLM key and phone line
  countries: { code: string; dial: number }[];
  providers: Provider[];
  engine: Engine | "text";
  seconds: number;
};
export type Session = { serverUrl: string; token: string };
export type Line = { host: string; username: string; password: string; caller_id: string };
export type Model = { provider: string; name: string; api_key: string };
export type Own = { prompt: string; model: Model; line: Line };

const EMPTY: Own = {
  prompt: "",
  model: { provider: "gemini", name: "", api_key: "" }, // has a free tier and works with both engines,
  line: { host: "", username: "", password: "", caller_id: "" },
};

// A visitor's own details live in this tab only: sessionStorage is gone when the tab closes.
const KEY = "setup";
export function loadOwn(): Own {
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY) ?? "{}") as Partial<Own>;
    return { prompt: saved.prompt ?? "", model: { ...EMPTY.model, ...saved.model }, line: { ...EMPTY.line, ...saved.line } };
  } catch {
    return EMPTY;
  }
}
export function saveOwn(own: Own | null) {
  if (own) sessionStorage.setItem(KEY, JSON.stringify(own));
  else sessionStorage.removeItem(KEY);
}
export const hasLine = ({ line }: Own) => Boolean(line.host && line.caller_id);
export const hasAgent = ({ prompt, model }: Own) => Boolean(prompt && model.api_key);

/** What a call still needs before it can start; the setup page asks for exactly that. */
export type Missing = "agent" | "line" | "gemini";
export function missing(options: Options, own: Own, call: Engine | "phone"): Missing | null {
  if (!hasAgent(own) && !options.openAccess) return "agent";
  if (call === "phone") return hasLine(own) || options.sharedLine ? null : "line";
  return call === "realtime" && hasAgent(own) && own.model.provider !== "gemini" ? "gemini" : null;
}

async function request<T>(path: string, body?: object): Promise<T> {
  const res = await fetch(path, body && { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (res.ok) return data as T;
  throw new Error(typeof data.detail === "string" ? data.detail : "That didn't work. Check what you entered and try again.");
}

const setup = (own: Own) => (hasAgent(own) ? { prompt: own.prompt, model: own.model } : undefined);
export const getOptions = () => request<Options>("/api/options");
export const checkSetup = (own: Own) => request<{ ok: boolean }>("/api/check", setup(own));
export const startSession = (engine: Engine, own: Own) => request<Session>("/api/session", { engine, setup: setup(own) });
export const startCall = (number: string, own: Own) =>
  request<Session>("/api/call", { number, consent: true, setup: setup(own), line: hasLine(own) ? own.line : undefined });
