// Puts the compiled contract on Stellar testnet and opens the standing vault that visitors try to rob.
//   node scripts/deploy.ts path/to/sorapay_payroll.wasm
// The file comes from the `contract-build` branch, where GitHub builds it from this source.
import "./env.ts";
import { createHash, randomBytes } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { Address, Operation, SorobanDataBuilder, type Transaction, TransactionBuilder, xdr } from "@stellar/stellar-sdk";
import { PASSPHRASE, USDC_CONTRACT, arg, contractAddress, ledgerTime, readVault, sendOp, soroban, submit } from "../lib/chain.ts";
import { attestation, burnToStellar, finishOnStellar } from "../lib/bridge.ts";
import { NAMES, agentKey, demoKeys, sponsoredApproval, treasury, watch } from "../lib/server.ts";

const wasm = readFileSync(process.argv[2]);
const wasmSha256 = createHash("sha256").update(wasm).digest("hex");
const owner = treasury(), salt = randomBytes(32);
const { hash: upload } = await sendOp(owner, Operation.uploadContractWasm({ wasm }), 2_000_000_000);
console.log("uploaded", upload);

// Keep the program itself alive for 90 days. Every vault shares it, so only the deployer pays for that.
const code = xdr.LedgerKey.contractCode(new xdr.LedgerKeyContractCode({ hash: Buffer.from(wasmSha256, "hex") }));
const renew = new TransactionBuilder(await soroban.getAccount(owner.publicKey()), { fee: "200000", networkPassphrase: PASSPHRASE })
  .addOperation(Operation.extendFootprintTtl({ extendTo: 90 * 17_280 })).setSorobanData(new SorobanDataBuilder().setReadOnly([code]).build()).setTimeout(90).build();
const renewal = (await soroban.prepareTransaction(renew)) as Transaction;
console.log("renewing the code for 90 days costs", Number(renewal.fee) / 1e7, "XLM");
renewal.sign(owner);
console.log("renewed", await submit(renewal));

// The showcase workers are ordinary derived test wallets, made ready the way real workers are.
const workers = demoKeys("5".repeat(24)).workers;
for (const w of workers) {
  const approval = await sponsoredApproval(w.publicKey());
  if (!approval) continue;
  const tx = TransactionBuilder.fromXDR(approval, PASSPHRASE) as Transaction;
  tx.sign(w);
  if ((await submit(tx)) === "clash") throw new Error("Stellar is busy. Run this again.");
}
const { hash: deploy } = await sendOp(owner, Operation.createCustomContract({
  address: new Address(owner.publicKey()), wasmHash: Buffer.from(wasmSha256, "hex"), salt,
  constructorArgs: [arg.address(owner.publicKey()), arg.address(agentKey().publicKey()), arg.address(USDC_CONTRACT), arg.time((await ledgerTime()) + 7 * 86_400), arg.time(7 * 86_400),
    arg.workers(workers.map((w, i) => ({ address: w.publicKey(), pay: [200_000n, 200_000n, 300_000n][i] })))],
}));
const showcase = contractAddress(owner.publicKey(), salt);
console.log("showcase", showcase, deploy);
const left = await burnToStellar(300_000n, showcase); // $0.30, brought from Arc like any other payroll money
const signed = await attestation(left, showcase, 60_000);
if (!signed) throw new Error("Circle hasn't confirmed " + left);
console.log("filled", await finishOnStellar(owner, signed));
await watch(showcase);
const v = await readVault(showcase);
console.log(NAMES.length, "workers; available", v.available, "; agent ok:", v.agent === agentKey().publicKey());
writeFileSync(new URL("../deployment.json", import.meta.url), JSON.stringify({ network: "testnet", wasmSha256, upload, showcase, deploy }, null, 2) + "\n");
