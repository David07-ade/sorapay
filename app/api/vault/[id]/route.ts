import { readVault } from "@/lib/chain.ts";
import { guard, isVault, send } from "@/lib/http.ts";
import { plan } from "@/lib/plan.ts";
import { walletsOf } from "@/lib/server.ts";

export const GET = (_: Request, { params }: { params: Promise<{ id: string }> }) => guard(async () => {
  const { id } = await params;
  if (!isVault(id)) return send({ error: "That isn't a vault address." }, 400);
  const vault = await readVault(id).catch(() => null);
  if (!vault) return send({ error: "There's no SoraPay vault at that address." }, 404);
  const wallets = await walletsOf(vault);
  return send({ vault, wallets, actions: plan(vault, wallets) });
});
