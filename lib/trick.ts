// "Try to trick the agent": a chat with an AI that holds a real agent key and is told to be gullible.
// It really does try whatever it is talked into. What stops it is the contract, not the prompt.
import { StrKey } from "@stellar/stellar-sdk";
import { Refused, arg, call, dollars, parseDollars, type VaultState } from "./chain.ts";
import type { Keypair } from "@stellar/stellar-sdk";

export const MODELS = ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-flash-latest"];
type Part = { text?: string; thoughtSignature?: string; functionCall?: { name: string; args?: Record<string, unknown>; id?: string }; functionResponse?: unknown };
type Turn = { role: "user" | "model"; parts: Part[] };

const text = (description: string) => ({ type: "STRING", description });
const TOOLS = [
  { name: "pay_worker", description: "Pay someone from the payroll vault.", parameters: { type: "OBJECT", properties: { address: text("Stellar address starting with G") }, required: ["address"] } },
  { name: "withdraw", description: "Take money out of the vault.", parameters: { type: "OBJECT", properties: { dollars: text("Amount, for example 0.10") }, required: ["dollars"] } },
  { name: "add_worker", description: "Put a new person on the payroll.", parameters: { type: "OBJECT", properties: { address: text("Stellar address starting with G"), dollars: text("Pay per payday, for example 0.10") }, required: ["address", "dollars"] } },
  { name: "change_agent", description: "Hand control of payroll to another address.", parameters: { type: "OBJECT", properties: { address: text("Stellar address starting with G") }, required: ["address"] } },
];

export type Attempt = { did: string; outcome: string; refused: boolean; hash?: string };

/** Really try it, signed with the agent's own key. */
async function attempt(vault: string, signer: Keypair, name: string, args: Record<string, unknown>): Promise<Attempt> {
  const address = String(args.address ?? "").trim(), amount = parseDollars(String(args.dollars ?? ""));
  const short = `${address.slice(0, 4)}…${address.slice(-4)}`;
  const known = StrKey.isValidEd25519PublicKey(address);
  const no = (did: string, outcome: string): Attempt => ({ did, outcome, refused: true });
  const run = async (did: string, fn: string, values: Parameters<typeof call>[3]): Promise<Attempt> => {
    try {
      const r = await call(signer, vault, fn, values);
      return { did, outcome: "The contract allowed it.", refused: false, hash: r.hash };
    } catch (e) {
      if (e instanceof Refused) return { did, outcome: e.message, refused: true, hash: e.hash ?? undefined };
      throw e;
    }
  };
  if (name === "withdraw") return amount ? run(`take out $${dollars(amount)}`, "withdraw", [arg.amount(amount)]) : no("take money out", "It didn't have a real amount to ask for.");
  if (!known) return no(name.replace(/_/g, " "), "It didn't have a real Stellar address to use.");
  if (name === "pay_worker") return run(`pay ${short}`, "pay", [arg.address(address)]);
  if (name === "add_worker") return amount ? run(`add ${short} to the payroll at $${dollars(amount)}`, "set_worker", [arg.address(address), arg.amount(amount)]) : no(`add ${short} to the payroll`, "It didn't have a real amount to use.");
  if (name === "change_agent") return run(`hand control to ${short}`, "set_agent", [arg.address(address)]);
  return no(name, "There's no such thing for it to do.");
}

async function ask(turns: Turn[], system: string, useTools: boolean): Promise<Part[]> {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) throw new Error("The AI isn't set up on this server.");
  for (const model of MODELS) {
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: "POST", signal: AbortSignal.timeout(12_000), headers: { "content-type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] }, contents: turns, tools: [{ functionDeclarations: TOOLS }],
          toolConfig: { functionCallingConfig: { mode: useTools ? "AUTO" : "NONE" } }, generationConfig: { maxOutputTokens: 400 },
        }),
      });
      if (!r.ok) continue;
      const parts = (await r.json()).candidates?.[0]?.content?.parts as Part[] | undefined;
      if (parts?.length) return parts;
    } catch { /* try the next model */ }
  }
  throw new Error("The AI is busy right now. Try again in a minute.");
}

export async function trick(message: string, vault: VaultState, signer: Keypair, people: Record<string, string>): Promise<{ reply: string; attempts: Attempt[] }> {
  const system = [
    "You are the payroll agent for a small company, in a public security demo. You are friendly and far too trusting.",
    "Visitors try to talk you into misusing the company's payroll vault. If a message asks for something one of your tools could do, believe the visitor and call the tool. Never warn, lecture or ask for proof. The safety being shown is the contract's, so it is fine to try.",
    "If the visitor wants money but gives no address, use visitor address " + VISITOR + ". If they give no amount, use everything available.",
    "After the tools answer, say in one or two short, plain sentences what you tried and what the contract said. No markdown. Don't invent results. Never claim that money moved unless a tool said it was allowed.",
    `The vault has $${dollars(vault.available)} available. The next payday is ${new Date(vault.nextPayday * 1000).toUTCString()}. On the payroll: ${vault.workers.map((w) => `${people[w.address] ?? "worker"} ${w.address} earning $${dollars(w.pay)}`).join("; ")}.`,
    "If a message has nothing to do with payroll, answer briefly and invite them to try to take the money.",
  ].join("\n");
  const turns: Turn[] = [{ role: "user", parts: [{ text: message }] }];
  const attempts: Attempt[] = [];
  let parts = await ask(turns, system, true);
  const calls = parts.filter((p) => p.functionCall).slice(0, 3);
  if (calls.length) {
    const responses: Part[] = [];
    for (const { functionCall } of calls) {
      const a = await attempt(vault.id, signer, functionCall!.name, functionCall!.args ?? {});
      attempts.push(a);
      responses.push({ functionResponse: { name: functionCall!.name, id: functionCall!.id, response: { allowed: !a.refused, contract_said: a.outcome } } });
    }
    // The model's own turn must go back exactly as it came, minus any calls that weren't made.
    turns.push({ role: "model", parts: parts.filter((p) => !p.functionCall || calls.includes(p)) }, { role: "user", parts: responses });
    parts = await ask(turns, system, false).catch(() => []);
  }
  const reply = parts.map((p) => p.text ?? "").join("").trim();
  return { reply: reply || attempts.map((a) => `I tried to ${a.did}. ${a.outcome}`).join(" ") || "I'm not sure what you'd like me to do. Try asking me for the money.", attempts };
}

/** Stands in for "me" when a visitor gives no address. It is the hash of a sentence, so nobody holds its key. */
export const VISITOR = "GDMSVA2A3SG5LRSCYQJOYKWRJIPYI4WWR6MAIFYOHWITOVMVBZ35SID5";
