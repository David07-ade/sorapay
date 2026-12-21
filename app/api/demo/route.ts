import { allow, body, guard, send } from "@/lib/http.ts";
import { approveForChi, createDemoVault, demoKeys, demoVault, isSession, openDemoAccounts } from "@/lib/server.ts";
export const maxDuration = 60;

/** The parts of the live demo that aren't the agent's job: opening accounts and creating the vault. */
export const POST = (req: Request) => guard(async () => {
  const { step, session } = await body(req);
  if (!isSession(session)) return send({ error: "That demo link isn't valid. Start a new one." }, 400);
  if (step === "open") {
    if (!allow(req, "demo", 12)) return send({ error: "That's a lot of paydays in one hour. Try again a little later." }, 429);
    const hash = await openDemoAccounts(session);
    return send({ hash, vault: demoVault(session), workers: demoKeys(session).workers.map((w) => w.publicKey()) });
  }
  if (step === "vault") return send(await createDemoVault(session));
  if (step === "approve") return send({ hash: await approveForChi(session) });
  return send({ error: "Unknown step." }, 400);
});
