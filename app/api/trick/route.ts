import deployment from "@/deployment.json";
import { readVault } from "@/lib/chain.ts";
import { allow, body, guard, send } from "@/lib/http.ts";
import { NAMES, agentKey } from "@/lib/server.ts";
import { trick } from "@/lib/trick.ts";
export const maxDuration = 60;

export const POST = (req: Request) => guard(async () => {
  const { message } = await body(req);
  if (typeof message !== "string" || !message.trim()) return send({ error: "Write something to the agent first." }, 400);
  if (message.length > 600) return send({ error: "Keep it under 600 characters." }, 400);
  if (!allow(req, "trick", 25)) return send({ error: "You've tried 25 times this hour. The money is still there. Try again later." }, 429);
  const vault = await readVault(deployment.showcase);
  const people = Object.fromEntries(vault.workers.map((w, i) => [w.address, NAMES[i] ?? "worker"]));
  const result = await trick(message.trim(), vault, agentKey(), people);
  return send({ ...result, vault: deployment.showcase, available: (await readVault(deployment.showcase)).available });
});
