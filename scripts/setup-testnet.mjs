// Creates test-only keys in .env.local (never printed), funds the Stellar account with Friendbot,
// adds the USDC trustline, and checks that every contract the transfer needs is live.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { Asset, BASE_FEE, Horizon, Keypair, Networks, Operation, TransactionBuilder, rpc } from "@stellar/stellar-sdk";
import { createPublicClient, erc20Abi, formatUnits, http } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { arcTestnet, baseSepolia } from "viem/chains";

const ENV = new URL("../.env.local", import.meta.url);
if (!existsSync(ENV)) {
  writeFileSync(ENV, `EVM_PRIVATE_KEY=${generatePrivateKey()}\nSTELLAR_SECRET_KEY=${Keypair.random().secret()}\n`, { mode: 0o600 });
}
const env = Object.fromEntries(readFileSync(ENV, "utf8").trim().split("\n").map((l) => l.split(/=(.*)/s).slice(0, 2)));
const evm = privateKeyToAccount(env.EVM_PRIVATE_KEY);
const stellar = Keypair.fromSecret(env.STELLAR_SECRET_KEY);
console.log("EVM test address:    ", evm.address);
console.log("Stellar test address:", stellar.publicKey());

const USDC = new Asset("USDC", "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5");
const horizon = new Horizon.Server("https://horizon-testnet.stellar.org");
const soroban = new rpc.Server("https://soroban-testnet.stellar.org");
let account = await horizon.loadAccount(stellar.publicKey()).catch(() => null);
if (!account) {
  const r = await fetch(`https://friendbot.stellar.org?addr=${stellar.publicKey()}`);
  console.log("friendbot:", r.status);
  account = await horizon.loadAccount(stellar.publicKey());
}
if (!account.balances.some((b) => b.asset_code === "USDC" && b.asset_issuer === USDC.getIssuer())) {
  const tx = new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase: Networks.TESTNET })
    .addOperation(Operation.changeTrust({ asset: USDC })).setTimeout(60).build();
  tx.sign(stellar);
  console.log("trustline tx:", (await horizon.submitTransaction(tx)).hash);
}
console.log("USDC contract derived from issuer:", USDC.contractId(Networks.TESTNET));
console.log("protocol version:", (await soroban.getLatestLedger()).protocolVersion);
for (const [name, id] of Object.entries({
  TokenMessengerMinter: "CDNG7HXAPBWICI2E3AUBP3YZWZELJLYSB6F5CC7WLDTLTHVM74SLRTHP",
  MessageTransmitter: "CBJ6MTCKKZG73PMDZCJMSFRD7DQEMI4FKDH7CGDSV4W6FHCRBCQAVVJY",
  CctpForwarder: "CA66Q2WFBND6V4UEB7RD4SAXSVIWMD6RA4X3U32ELVFGXV5PJK4T4VSZ",
})) {
  const live = await soroban.getContractWasmByContractId(id).then((w) => `live, ${w.length} bytes`, (e) => `NOT FOUND ${e.message ?? e}`);
  console.log(`Stellar ${name}:`, live);
}
for (const [chain, usdc] of [[arcTestnet, "0x3600000000000000000000000000000000000000"], [baseSepolia, "0x036CbD53842c5426634e7929541eC2318f3dCF7e"]]) {
  try {
    const c = createPublicClient({ chain, transport: http() });
    const code = await c.getCode({ address: "0x8FE6B999Dc680CcFDD5Bf7EB0974218be2542DAA" });
    const bal = await c.readContract({ address: usdc, abi: erc20Abi, functionName: "balanceOf", args: [evm.address] });
    console.log(`${chain.name} (id ${chain.id}): messenger ${code ? "live" : "MISSING"}, our USDC ${formatUnits(bal, 6)}`);
  } catch (e) { console.log(chain.name, "error:", e.shortMessage ?? e.message); }
}
