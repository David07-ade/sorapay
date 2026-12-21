// Proves the problem on Stellar testnet, using a stand-in dollar we issue ourselves:
// paying a worker who has not approved the currency fails; setting the pay aside works; and after the
// worker approves, they can collect it.
import { Asset, BASE_FEE, Claimant, Horizon, Keypair, Networks, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
const h = new Horizon.Server("https://horizon-testnet.stellar.org");
const [boss, worker] = [Keypair.random(), Keypair.random()];
await Promise.all([boss, worker].map((k) => fetch(`https://friendbot.stellar.org?addr=${k.publicKey()}`)));
const TUSD = new Asset("TUSD", boss.publicKey());
async function send(who, op) {
  const tx = new TransactionBuilder(await h.loadAccount(who.publicKey()), { fee: BASE_FEE, networkPassphrase: Networks.TESTNET }).addOperation(op).setTimeout(60).build();
  tx.sign(who);
  try { return "OK  " + (await h.submitTransaction(tx)).hash; }
  catch (e) { return "FAILED " + JSON.stringify(e.response?.data?.extras?.result_codes ?? e.message); }
}
const pay = () => Operation.payment({ destination: worker.publicKey(), asset: TUSD, amount: "100" });
console.log("1. pay worker who is not ready:", await send(boss, pay()));
console.log("2. set the pay aside instead:  ", await send(boss, Operation.createClaimableBalance({ asset: TUSD, amount: "100", claimants: [new Claimant(worker.publicKey())] })));
const id = (await h.claimableBalances().claimant(worker.publicKey()).call()).records[0].id;
console.log("3. worker collects too early:  ", await send(worker, Operation.claimClaimableBalance({ balanceId: id })));
console.log("4. worker approves:            ", await send(worker, Operation.changeTrust({ asset: TUSD })));
console.log("5. worker collects:            ", await send(worker, Operation.claimClaimableBalance({ balanceId: id })));
console.log("6. a normal payment now:       ", await send(boss, pay()));
console.log("worker balance:", (await h.loadAccount(worker.publicKey())).balances.find((b) => b.asset_code === "TUSD")?.balance);
