// The AI helper's answers, checked before anyone sees them. Pure functions, used by the server and the
// browser. The AI only ever fills in a form or writes words: it never signs, so nothing here moves money.
import { StrKey } from "@stellar/stellar-sdk";
import { dollars, parseDollars } from "./chain.ts";

export type DraftWorker = { name: string; pay: string; address: string };
/** A payroll the AI read from a sentence. `null` means "it didn't say", so the form keeps what it has. */
export type Draft = { workers: DraftWorker[]; first: string | null; every: 1 | 7 | 14 | 30 | null; notes: string[] };

const EVERY: Record<string, 1 | 7 | 14 | 30> = { day: 1, daily: 1, week: 7, weekly: 7, "two weeks": 14, fortnight: 14, "30 days": 30, month: 30, monthly: 30 };
const line = (s: unknown, max: number) => (typeof s === "string" ? s.replace(/\s+/g, " ").trim().slice(0, max) : "");
const list = (x: unknown) => (Array.isArray(x) ? x : []);
const NOISE = /address|wallet|stellar|separately|(schedule|payday|frequency)\b.*\b(not|wasn't|isn't)\b.*\b(given|specified|stated|provided)/i;

/**
 * Keep only what is safe and makes sense: real amounts, a real date, at most 20 people, and a wallet
 * address only if the person typed that exact address. A model can invent a plausible address; this can't.
 */
export function cleanDraft(raw: unknown, typed: string): Draft {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  // The form already handles missing addresses, and everyone shares one schedule, so notes about either only confuse.
  const notes = list(r.notes).map((n) => line(n, 160)).filter((n) => n && !NOISE.test(n)).slice(0, 3);
  const workers: DraftWorker[] = [];
  for (const w of list(r.workers).slice(0, 20)) {
    const o = (w && typeof w === "object" ? w : {}) as Record<string, unknown>;
    const name = line(o.name, 40);
    if (!name) continue;
    const amount = parseDollars(line(o.pay, 30).replace(/[$,\s]|usd|dollars?/gi, ""));
    const address = line(o.address, 56).toUpperCase();
    workers.push({ name, pay: amount ? dollars(amount).replace(/,/g, "") : "", address: StrKey.isValidEd25519PublicKey(address) && typed.toUpperCase().includes(address) ? address : "" });
  }
  const when = line(r.first, 16);
  const date = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(when) && !Number.isNaN(new Date(when).getTime()) ? when : null;
  return { workers, first: date, every: EVERY[line(r.every, 20).toLowerCase()] ?? null, notes };
}

/**
 * This is test money, so a payday may cost at most `limit`. If the typed amounts are bigger, divide them
 * all by the smallest power of ten that fits, and say so. Returns the divisor (1 if nothing changed).
 */
export function fitTestMoney(workers: DraftWorker[], limit: bigint): { workers: DraftWorker[]; by: number } {
  const total = workers.reduce((s, w) => s + (parseDollars(w.pay) ?? 0n), 0n);
  let by = 1n;
  while (total / by > limit && by < 10n ** 9n) by *= 10n;
  if (by === 1n) return { workers, by: 1 };
  return { workers: workers.map((w) => { const p = parseDollars(w.pay); return { ...w, pay: p ? dollars(p / by > 0n ? p / by : 1n).replace(/,/g, "") : w.pay }; }), by: Number(by) };
}

/** One worker who can't be paid yet, as the helper is told about them. */
export type Stuck = { id: string; name: string; pay: string; bounced: boolean; waiting: string };
export type Explained = { summary: string; messages: Record<string, string>; byAi: boolean };

/** The AI's explanation, checked: plain length limits, and a message only for people it was asked about. */
export function cleanExplained(raw: unknown, stuck: Stuck[]): Explained | null {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const summary = line(r.summary, 420);
  if (!summary) return null;
  const messages: Record<string, string> = {};
  for (const m of list(r.messages)) {
    const o = (m && typeof m === "object" ? m : {}) as Record<string, unknown>;
    const id = line(o.id, 8), text = typeof o.text === "string" ? o.text.trim().slice(0, 600) : "";
    if (!stuck.some((s) => s.id === id) || !text) continue;
    messages[id] = text.includes("{link}") ? text : `${text}\n{link}`;
  }
  for (const s of stuck) messages[s.id] ??= fallback(s, "").messages[s.id];
  return { summary, messages, byAi: true };
}

/** The same help without the AI, so the page still says something useful when the AI is down. */
export function fallback(s: Stuck, payday: string): { summary: string; messages: Record<string, string> } {
  return {
    summary: s.waiting
      ? `${s.name}'s wallet couldn't receive dollars on payday, so $${s.waiting} was set aside for them. It's safe: only ${s.name} can collect it, once they approve dollars.`
      : `${s.name}'s wallet can't receive dollars yet${s.bounced ? ", so their test cent bounced" : ""}. If nothing changes, their $${s.pay} would be set aside on payday${payday ? ` (${payday})` : ""} instead of arriving. They need to tap one button to fix it.`,
    messages: { [s.id]: `Hi ${s.name}, ${s.waiting ? `your pay of $${s.waiting} is waiting for you` : `payday is ${payday || "coming up"}`}. Your wallet needs to say yes to dollars first. Please open this link and tap "Let my wallet receive dollars". It takes a few seconds.\n{link}` },
  };
}
