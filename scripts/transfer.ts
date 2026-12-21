// Moves test USDC from Arc Testnet to the Stellar treasury and proves it arrived.
//   node scripts/transfer.ts [dollars, default 1]     start a transfer
//   node scripts/transfer.ts --resume 0xBURN_HASH     finish one that was interrupted after the burn
import { readFileSync } from "node:fs";
import { Contract, Horizon, Keypair, Networks, TransactionBuilder, rpc, xdr } from "@stellar/stellar-sdk";
import { createPublicClient, createWalletClient, erc20Abi, formatUnits, http, parseAbi, parseUnits, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { arcTestnet } from "viem/chains";
import { ARC_DOMAIN, ARC_MESSENGER, ARC_USDC, FORWARDER, USDC_ISSUER, buildBurn, checkBurn } from "../lib/cctp.ts";

const env = Object.fromEntries(readFileSync(new URL("../.env.local", import.meta.url), "utf8").trim().split("\n").map((l) => l.split(/=(.*)/s).slice(0, 2)));
const account = privateKeyToAccount(env.EVM_PRIVATE_KEY as Hex);
const treasury = Keypair.fromSecret(env.STELLAR_SECRET_KEY);
const arc = createPublicClient({ chain: arcTestnet, transport: http() });
const wallet = createWalletClient({ account, chain: arcTestnet, transport: http() });
const horizon = new Horizon.Server("https://horizon-testnet.stellar.org");
const soroban = new rpc.Server("https://soroban-testnet.stellar.org");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function treasuryUsdc() {
  const line = (await horizon.loadAccount(treasury.publicKey())).balances.find((b) => "asset_issuer" in b && b.asset_issuer === USDC_ISSUER);
  if (!line) throw new Error("The Stellar treasury has not approved USDC yet. Run scripts/setup-testnet.mjs first.");
  return line.balance;
}

async function burn(dollars: string): Promise<Hex> {
  const amount = parseUnits(dollars, 6);
  const have = await arc.readContract({ address: ARC_USDC, abi: erc20Abi, functionName: "balanceOf", args: [account.address] });
  if (have <= amount) throw new Error(`Need more than ${dollars} test USDC on Arc (fees are paid in USDC too); ${account.address} has ${formatUnits(have, 6)}.`);
  const b = buildBurn(amount, treasury.publicKey());
  const problems = checkBurn(b, treasury.publicKey());
  if (problems.length) throw new Error("Refusing to send: " + problems.join(" "));
  const approve = await wallet.writeContract({ address: ARC_USDC, abi: erc20Abi, functionName: "approve", args: [ARC_MESSENGER, amount] });
  if ((await arc.waitForTransactionReceipt({ hash: approve })).status !== "success") throw new Error("Approval failed: " + approve);
  const hash = await wallet.writeContract({
    address: ARC_MESSENGER,
    abi: parseAbi(["function depositForBurnWithHook(uint256 amount, uint32 destinationDomain, bytes32 mintRecipient, address burnToken, bytes32 destinationCaller, uint256 maxFee, uint32 minFinalityThreshold, bytes hookData)"]),
    functionName: "depositForBurnWithHook",
    args: [b.amount, b.destinationDomain, b.mintRecipient, b.burnToken, b.destinationCaller, b.maxFee, b.minFinalityThreshold, b.hookData],
  });
  if ((await arc.waitForTransactionReceipt({ hash })).status !== "success") throw new Error("Burn failed: " + hash);
  return hash;
}

async function attestation(hash: Hex) {
  for (const end = Date.now() + 15 * 60_000; Date.now() < end; await sleep(5000)) {
    const r = await fetch(`https://iris-api-sandbox.circle.com/v2/messages/${ARC_DOMAIN}?transactionHash=${hash}`);
    if (r.status === 404) continue; // not seen yet
    if (!r.ok) throw new Error("Circle's attestation service answered " + r.status);
    const m = (await r.json()).messages?.[0];
    if (m?.status === "complete") return m as { message: string; attestation: string };
  }
  throw new Error(`No attestation after 15 minutes. The money is safe; finish later with --resume ${hash}`);
}

async function mint(m: { message: string; attestation: string }) {
  const bytes = (hex: string) => xdr.ScVal.scvBytes(Buffer.from(hex.slice(2), "hex"));
  const tx = new TransactionBuilder(await soroban.getAccount(treasury.publicKey()), { fee: "1000000", networkPassphrase: Networks.TESTNET })
    .addOperation(new Contract(FORWARDER).call("mint_and_forward", bytes(m.message), bytes(m.attestation))).setTimeout(120).build();
  const prepared = await soroban.prepareTransaction(tx);
  prepared.sign(treasury);
  const sent = await soroban.sendTransaction(prepared);
  if (sent.status === "ERROR") throw new Error("Stellar rejected the mint");
  const done = await soroban.pollTransaction(sent.hash, { attempts: 30 });
  if (done.status !== "SUCCESS") throw new Error(`Mint ${done.status}: ${sent.hash}`);
  return sent.hash;
}

try {
  const [a, b] = process.argv.slice(2);
  const before = await treasuryUsdc();
  const hash = a === "--resume" ? (b as Hex) : await burn(a ?? "1");
  console.log("1. left Arc:      ", hash);
  const started = Date.now();
  const m = await attestation(hash);
  console.log(`2. Circle signed:  after ${Math.round((Date.now() - started) / 1000)} s`);
  console.log("3. on Stellar:    ", await mint(m));
  console.log(`4. treasury USDC:  ${before} -> ${await treasuryUsdc()}`);
} catch (e) {
  console.error("Stopped:", (e as Error).message);
  process.exitCode = 1;
}
