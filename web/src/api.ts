export type Engine = "realtime" | "cascade";
export type Options = {
  sharedLine: boolean; // the site has a phone number of its own
  ownLine: boolean; // visitors may bring their own SIP line and model keys
  countries: { code: string; dial: number }[];
  engine: Engine | "text";
  seconds: number;
};
export type Session = { serverUrl: string; token: string };
export type Line = { host: string; username: string; password: string; caller_id: string };
export type Keys = { google_api_key: string; llm_provider: "deepseek" | "openai" | "groq"; llm_api_key: string };
export type Own = { line: Line; keys: Keys };

const EMPTY: Own = {
  line: { host: "", username: "", password: "", caller_id: "" },
  keys: { google_api_key: "", llm_provider: "deepseek", llm_api_key: "" },
};

// A visitor's own details live in this tab only: sessionStorage is gone when the tab closes.
const KEY = "own-line";
export function loadOwn(): Own {
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY) ?? "{}") as Partial<Own>;
    return { line: { ...EMPTY.line, ...saved.line }, keys: { ...EMPTY.keys, ...saved.keys } };
  } catch {
    return EMPTY;
  }
}
export function saveOwn(own: Own | null) {
  if (own) sessionStorage.setItem(KEY, JSON.stringify(own));
  else sessionStorage.removeItem(KEY);
}
export const hasLine = (own: Own) => Boolean(own.line.host && own.line.caller_id);
const givenKeys = ({ keys }: Own) => (keys.google_api_key || keys.llm_api_key ? keys : undefined);

async function request<T>(path: string, body?: object): Promise<T> {
  const res = await fetch(path, body && { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (res.ok) return data as T;
  throw new Error(typeof data.detail === "string" ? data.detail : "That didn't work. Check what you entered and try again.");
}

export const getOptions = () => request<Options>("/api/options");
export const startSession = (engine: Engine, own: Own) => request<Session>("/api/session", { engine, keys: givenKeys(own) });
export const startCall = (number: string, own: Own) =>
  request<Session>("/api/call", { number, consent: true, line: hasLine(own) ? own.line : undefined, keys: givenKeys(own) });
