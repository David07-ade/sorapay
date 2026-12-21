import { readVault } from "@/lib/chain.ts";
import { allow, body, guard, isVault, send } from "@/lib/http.ts";
import { agentKey, watch } from "@/lib/server.ts";
export const maxDuration = 30;

/** The address to name as a vault's agent. */
export const GET = () => guard(async () => send({ agent: agentKey().publicKey() }));

/** Ask the agent to look after a vault every day. */
export const POST = (req: Request) => guard(async () => {
  const { vault } = await body(req);
  if (!isVault(vault)) return send({ error: "That isn't a vault address." }, 400);
  if (!allow(req, "watch", 10)) return send({ error: "Too many requests. Try again a little later." }, 429);
  if ((await readVault(vault)).agent !== agentKey().publicKey()) return send({ error: "SoraPay isn't the agent for that vault." }, 400);
  await watch(vault);
  return send({ watching: true });
});
