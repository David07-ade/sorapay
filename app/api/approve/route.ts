import { allow, body, guard, isWallet, send } from "@/lib/http.ts";
import { sponsoredApproval } from "@/lib/server.ts";
export const maxDuration = 30;

/** A transaction for the worker to sign that lets their wallet receive dollars, with the deposit paid. */
export const POST = (req: Request) => guard(async () => {
  const { worker } = await body(req);
  if (!isWallet(worker)) return send({ error: "That isn't a Stellar wallet address." }, 400);
  if (!allow(req, "approve", 30)) return send({ error: "Too many requests. Try again a little later." }, 429);
  return send({ transaction: await sponsoredApproval(worker) });
});
