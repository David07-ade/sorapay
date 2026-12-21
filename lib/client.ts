// Browser helpers: calling the API, and the test wallet kept in this browser.
"use client";
import { unpack, pack } from "./wire.ts";

export async function api<T>(path: string, data?: unknown): Promise<T> {
  let r: Response;
  try {
    r = await fetch(path, data === undefined ? { cache: "no-store" } : { method: "POST", headers: { "content-type": "application/json" }, body: pack(data) });
  } catch {
    throw new Error("Can't reach SoraPay. Check your connection and try again.");
  }
  const text = await r.text();
  let value: T & { error?: string };
  try {
    value = unpack(text);
  } catch {
    throw new Error("SoraPay took too long to answer. Try again.");
  }
  if (!r.ok) throw new Error(value.error ?? "Something went wrong. Try again.");
  return value;
}

export const short = (address: string) => `${address.slice(0, 4)}…${address.slice(-4)}`;
export const randomId = () => [...crypto.getRandomValues(new Uint8Array(12))].map((b) => b.toString(16).padStart(2, "0")).join("");

const WALLET = "sorapay-test-wallet";
/** The secret of this browser's test wallet, or null. It only ever holds pretend money. */
export const savedWallet = () => { try { return localStorage.getItem(WALLET); } catch { return null; } };
export const saveWallet = (secret: string) => { try { localStorage.setItem(WALLET, secret); } catch { /* private window: the wallet lasts until the page closes */ } };

export function remember<T>(key: string, value?: T): T | null {
  try {
    if (value !== undefined) localStorage.setItem("sorapay:" + key, JSON.stringify(value));
    const found = localStorage.getItem("sorapay:" + key);
    return found ? (JSON.parse(found) as T) : null;
  } catch {
    return value ?? null;
  }
}
