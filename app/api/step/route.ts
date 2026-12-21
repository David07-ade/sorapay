import { allow, body, guard, isVault, send } from "@/lib/http.ts";
import { isSession, step } from "@/lib/server.ts";
export const maxDuration = 60;

/**
 * Let the agent do the next thing a vault needs. Anyone may ask, because the agent only ever does what
 * its plan says, and the contract only allows paying listed workers.
 */
export const POST = (req: Request) => guard(async () => {
  const { vault, session, burn } = await body(req);
  if (!isVault(vault)) return send({ error: "That isn't a vault address." }, 400);
  if (burn !== undefined && !(typeof burn === "string" && /^0x[0-9a-f]{64}$/.test(burn))) return send({ error: "That isn't a transfer." }, 400);
  if (!allow(req, "step", 400)) return send({ error: "Too many requests. Try again a little later." }, 429);
  return send(await step(vault, isSession(session) ? session : undefined, burn));
});
