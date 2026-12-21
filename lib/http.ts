// Small helpers shared by the API routes.
import { StrKey } from "@stellar/stellar-sdk";
import { pack } from "./wire.ts";

export const send = (value: unknown, status = 200) => new Response(pack(value), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
export const isVault = (s: unknown): s is string => typeof s === "string" && StrKey.isValidContract(s);
export const isWallet = (s: unknown): s is string => typeof s === "string" && StrKey.isValidEd25519PublicKey(s);

/** The request's JSON object, or an empty one if it isn't valid or is suspiciously large. */
export async function body(req: Request): Promise<Record<string, unknown>> {
  const text = await req.text();
  if (text.length > 10_000) return {};
  try {
    const value = JSON.parse(text);
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  } catch {
    return {};
  }
}

const hits = new Map<string, number[]>();
/**
 * True if this visitor may do `what` again: at most `max` times an hour. Counted per running server,
 * so it slows down a runaway page or a bored visitor rather than a determined attacker. What is at
 * stake is free test money.
 */
export function allow(req: Request, what: string, max: number): boolean {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "local";
  const key = `${what}:${ip}`, now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < 3_600_000);
  if (recent.length >= max) return false;
  hits.set(key, [...recent, now]);
  if (hits.size > 5000) hits.clear();
  return true;
}

/** Run a route, turning an unexpected failure into a message that says what to do and nothing private. */
export async function guard(work: () => Promise<Response>): Promise<Response> {
  try {
    return await work();
  } catch (e) {
    console.error(e);
    const message = e instanceof Error && e.name !== "TypeError" && e.message.length < 240 ? e.message : "Something went wrong talking to the blockchain. Try again in a moment.";
    return send({ error: message }, 502);
  }
}
