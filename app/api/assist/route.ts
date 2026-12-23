import { readVault } from "@/lib/chain.ts";
import { dollars } from "@/lib/chain.ts";
import { draftPayroll, explainStuck } from "@/lib/assist.ts";
import { type Stuck, fallback } from "@/lib/helper.ts";
import { allow, body, guard, isVault, send } from "@/lib/http.ts";
import { walletsOf } from "@/lib/server.ts";
export const maxDuration = 45;

/**
 * The AI helper. "draft" reads a payroll from a sentence; "explain" says why people can't be paid yet and
 * writes them a message. Either way it only returns words for the page: the owner still checks and signs.
 */
export const POST = (req: Request) => guard(async () => {
  const b = await body(req);
  if (!allow(req, "assist", 30)) return send({ error: "The helper has answered 30 times this hour. Try again later." }, 429);

  if (b.kind === "draft") {
    const typed = typeof b.text === "string" ? b.text.trim() : "";
    if (!typed) return send({ error: "Describe your payroll first, for example: pay Ada $40 and Ben $35 every Friday." }, 400);
    if (typed.length > 800) return send({ error: "Keep it under 800 characters." }, 400);
    const now = typeof b.now === "string" ? b.now.slice(0, 60) : new Date().toISOString();
    return send({ draft: await draftPayroll(typed, now) });
  }

  if (b.kind === "explain" && isVault(b.vault)) {
    const v = await readVault(b.vault), wallets = await walletsOf(v);
    const names = (b.names && typeof b.names === "object" ? b.names : {}) as Record<string, unknown>;
    const payday = typeof b.payday === "string" ? b.payday.slice(0, 60) : "";
    const who = v.workers.filter((w) => wallets[w.address] !== "ready");
    if (!who.length) return send({ explained: null });
    const stuck: Stuck[] = who.map((w, i) => ({
      id: `w${i + 1}`, name: typeof names[w.address] === "string" ? String(names[w.address]).slice(0, 40) : `the worker ending ${w.address.slice(-4)}`,
      pay: dollars(w.pay), bounced: w.rehearsed > 0 && !w.ready, waiting: w.waiting > 0n ? dollars(w.waiting) : "",
    }));
    const daysLeft = Math.max(0, Math.ceil((v.nextPayday - v.now) / 86_400));
    const ai = await explainStuck(stuck, payday, daysLeft).catch(() => null);
    const plain = stuck.map((s) => fallback(s, payday));
    const out = ai ?? { summary: plain.map((p) => p.summary).join(" "), messages: Object.assign({}, ...plain.map((p) => p.messages)), byAi: false };
    // Hand messages back by wallet address, which the page knows; the ids were only for the AI.
    return send({ explained: { summary: out.summary, byAi: out.byAi, messages: Object.fromEntries(stuck.map((s, i) => [who[i].address, out.messages[s.id]])) } });
  }

  return send({ error: "Unknown request." }, 400);
});
