import type { Outcome } from "./call/Script";
import type { Channel } from "./call/useCall";

/** One past conversation. It stays in this browser: the site has no accounts, so nobody else may see it. */
export type Entry = { id: string; at: number; channel: Channel; number?: string; outcome: Outcome };

const KEY = "history";
const KEEP = 7 * 24 * 60 * 60 * 1000;
const MOST = 50;

const write = (entries: Entry[]) => localStorage.setItem(KEY, JSON.stringify(entries));

/** Newest first. Anything older than a week is deleted on the way. */
export function loadHistory(): Entry[] {
  try {
    const all = JSON.parse(localStorage.getItem(KEY) ?? "[]") as Entry[];
    const fresh = all.filter((e) => Date.now() - e.at < KEEP);
    if (fresh.length < all.length) write(fresh);
    return fresh;
  } catch {
    return []; // storage can be blocked
  }
}

export function remember(channel: Channel, outcome: Outcome, number?: string) {
  if (channel === "web" && outcome.lines.length === 0) return; // nothing was said, so there is nothing to look up
  const at = Date.now() - outcome.seconds * 1000;
  // The end of the number is enough to recognise a call.
  const entry: Entry = { id: String(Date.now()), at, channel, number: number?.slice(-4), outcome };
  try {
    write([entry, ...loadHistory()].slice(0, MOST));
  } catch {
    /* full or blocked storage never breaks the end of a call */
  }
}

export function forget(id?: string): Entry[] {
  const left = id ? loadHistory().filter((e) => e.id !== id) : [];
  try {
    write(left);
  } catch {
    /* nothing was stored */
  }
  return left;
}
