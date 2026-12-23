import { allow, body, guard, isWallet, send } from "@/lib/http.ts";
import { gas } from "@/lib/server.ts";
export const maxDuration = 30;

/** Free test XLM so a wallet can pay Stellar's small fees, for example to create a payroll. */
export const POST = (req: Request) => guard(async () => {
  const { wallet } = await body(req);
  if (!isWallet(wallet)) return send({ error: "That isn't a Stellar wallet address." }, 400);
  if (!allow(req, "gas", 10)) return send({ error: "Too many requests. Try again a little later." }, 429);
  return send({ gas: await gas(wallet) });
});
