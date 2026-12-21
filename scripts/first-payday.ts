// Deploys the payroll vault to Stellar testnet and runs a whole payday with real test USDC:
//   three workers, one whose wallet has not approved USDC yet.
//   node scripts/first-payday.ts path/to/sorapay_payroll.wasm
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { Address, Asset, BASE_FEE, Horizon, Keypair, Networks, Operation, TransactionBuilder, nativeToScVal, rpc, scValToNative } from "@stellar/stellar-sdk";
import { USDC_ISSUER } from "../lib/cctp.ts";

const envFile = new URL("../.env.local", import.meta.url);
const env = Object.fromEntries(readFileSync(envFile, "utf8").trim().split("\n").map((l) => l.split(/=(.*)/s).slice(0, 2)));
const wasm = readFileSync(process.argv[2]);
const owner = Keypair.fromSecret(env.STELLAR_SECRET_KEY);
const [agent, ada, ben, chi] = Array.from({ length: 4 }, () => Keypair.random());
const usdc = new Asset("USDC", USDC_ISSUER);
const server = new rpc.Server("https://soroban-testnet.stellar.org");
const horizon = new Horizon.Server("https://horizon-testnet.stellar.org");
const CENT = 100_000n; // 7 decimals
const names = new Map([[ada, "Ada"], [ben, "Ben"], [chi, "Chi"]]);
let failures = 0;
/** The blockchain's own clock. This computer's can be more than a minute off. */
const ledgerTime = async () => Date.parse((await horizon.ledgers().order("desc").limit(1).call()).records[0].closed_at) / 1000;
const step = (ok: boolean, text: string, detail = "") => { if (!ok) failures++; console.log(ok ? "ok  " : "FAIL", text, detail); };

/** Simulate, sign and send one operation; resolves to its hash and return value. */
async function send(who: Keypair, op: ReturnType<typeof Operation.payment>) {
  const tx = new TransactionBuilder(await server.getAccount(who.publicKey()), { fee: "1000000", networkPassphrase: Networks.TESTNET }).addOperation(op).setTimeout(60).build();
  const ready = await server.prepareTransaction(tx);
  ready.sign(who);
  const sent = await server.sendTransaction(ready);
  const done = await server.pollTransaction(sent.hash, { attempts: 30 });
  if (done.status !== "SUCCESS") throw new Error(`${done.status} ${sent.hash}`);
  return { hash: sent.hash, value: done.returnValue ? scValToNative(done.returnValue) : undefined };
}
const approveUsdc = async (who: Keypair) => {
  const tx = new TransactionBuilder(await horizon.loadAccount(who.publicKey()), { fee: BASE_FEE, networkPassphrase: Networks.TESTNET }).addOperation(Operation.changeTrust({ asset: usdc })).setTimeout(60).build();
  tx.sign(who);
  await horizon.submitTransaction(tx);
};
const holds = async (who: Keypair) => (await horizon.loadAccount(who.publicKey())).balances.find((b) => "asset_issuer" in b && b.asset_issuer === USDC_ISSUER)?.balance ?? "none";
const addr = (k: Keypair | string) => new Address(typeof k === "string" ? k : k.publicKey()).toScVal();
const amount = (n: bigint) => nativeToScVal(n, { type: "i128" });
const u64 = (n: number) => nativeToScVal(BigInt(n), { type: "u64" });

await Promise.all([agent, ada, ben, chi].map((k) => fetch(`https://friendbot.stellar.org?addr=${k.publicKey()}`)));
await Promise.all([approveUsdc(ada), approveUsdc(ben)]); // Chi is deliberately not ready

const sac = usdc.contractId(Networks.TESTNET);
const upload = await send(owner, Operation.uploadContractWasm({ wasm }));
const first = (await ledgerTime()) + 120; // payday in two minutes, after the rehearsal, then monthly
const deploy = await send(owner, Operation.createCustomContract({
  address: new Address(owner.publicKey()), wasmHash: createHash("sha256").update(wasm).digest(),
  constructorArgs: [addr(owner), addr(agent), addr(sac), u64(first), u64(30 * 86400)],
}));
const vault = String(deploy.value);
console.log("vault:", vault, "\nupload:", upload.hash, "\ndeploy:", deploy.hash);
const call = (who: Keypair, fn: string, ...args: Parameters<typeof Operation.invokeContractFunction>[0]["args"]) =>
  send(who, Operation.invokeContractFunction({ contract: vault, function: fn, args }));
const refused = async (text: string, attempt: Promise<unknown>) => {
  const reason = await attempt.then(() => null, (e: Error) => e.message);
  step(reason !== null, text, reason?.match(/Error\((?:Contract, #\d+|\w+, \w+)\)/)?.[0] ?? reason?.slice(0, 90) ?? "it was allowed!");
};

await send(owner, Operation.invokeContractFunction({ contract: sac, function: "transfer", args: [addr(owner), addr(vault), amount(60n * CENT)] }));
for (const [who, pay] of [[ada, 10n], [ben, 15n], [chi, 20n]] as const) await call(owner, "set_worker", addr(who), amount(pay * CENT));

console.log("-- rehearsal");
for (const who of [ada, ben, chi]) {
  const r = await call(agent, "rehearse", addr(who));
  step(r.value === (who !== chi), `${names.get(who)} ${r.value ? "can" : "cannot"} receive`, r.hash);
}
await refused("paying early is refused", call(agent, "pay", addr(ada)));
await refused("paying a stranger is refused", call(agent, "pay", addr(agent)));
await refused("the agent cannot withdraw", call(agent, "withdraw", amount(CENT)));

while ((await ledgerTime()) < first + 5) await new Promise((r) => setTimeout(r, 3000));
console.log("-- payday");
await refused("the owner cannot withdraw once pay is owed", call(owner, "withdraw", amount(20n * CENT)));
for (const who of [ada, ben, chi]) {
  const r = await call(agent, "pay", addr(who));
  step(r.value === (who !== chi), `${names.get(who)} ${r.value ? "paid" : "set aside"}`, r.hash);
}
await refused("paying twice is refused", call(agent, "pay", addr(ada)));
await approveUsdc(chi);
const late = await call(chi, "release", addr(chi));
step(late.value === 20n * CENT, "Chi approves USDC and collects the pay", late.hash);
const got = await Promise.all([ada, ben, chi].map(holds));
step(got.join() === "0.1100000,0.1600000,0.2000000", "final balances, test payments included:", got.join(" "));

writeFileSync(new URL("../deployment.json", import.meta.url), JSON.stringify({ network: "testnet", vault, wasmSha256: createHash("sha256").update(wasm).digest("hex"), upload: upload.hash, deploy: deploy.hash }, null, 2) + "\n");
console.log(failures ? `${failures} FAILED` : "all steps passed");
process.exitCode = failures ? 1 : 0;
