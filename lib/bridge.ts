// Bringing money from Arc to a vault on Stellar with Circle's CCTP. Server only: it signs on Arc.
import { Contract, Keypair, Operation, xdr } from "@stellar/stellar-sdk";
import { createPublicClient, createWalletClient, erc20Abi, http, parseAbi, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { arcTestnet } from "viem/chains";
import { ARC_DOMAIN, ARC_MESSENGER, ARC_USDC, FORWARDER, buildBurn, checkBurn, messageRecipient } from "./cctp.ts";
import { Refused, sendOp } from "./chain.ts";

const MESSENGER = parseAbi(["function depositForBurnWithHook(uint256 amount, uint32 destinationDomain, bytes32 mintRecipient, address burnToken, bytes32 destinationCaller, uint256 maxFee, uint32 minFinalityThreshold, bytes hookData)"]);
const arc = createPublicClient({ chain: arcTestnet, transport: http() });
const account = () => {
  const key = process.env.EVM_PRIVATE_KEY?.trim();
  if (!key) throw new Error("EVM_PRIVATE_KEY is not set");
  return privateKeyToAccount(key as Hex);
};

export const arcAddress = () => account().address;
export const arcBalance = () => arc.readContract({ address: ARC_USDC, abi: erc20Abi, functionName: "balanceOf", args: [account().address] });

/** Send USDC (six decimals) out of Arc, addressed to a vault. Resolves to the hash once it has left. */
export async function burnToStellar(amount: bigint, vault: string): Promise<Hex> {
  const burn = buildBurn(amount, vault);
  const problems = checkBurn(burn, vault);
  if (problems.length) throw new Error("Refusing to send: " + problems.join(" "));
  const from = account(), wallet = createWalletClient({ account: from, chain: arcTestnet, transport: http() });
  const allowed = await arc.readContract({ address: ARC_USDC, abi: erc20Abi, functionName: "allowance", args: [from.address, ARC_MESSENGER] });
  if (allowed < amount) {
    // Approve twenty dollars at once, so most transfers skip this step. Test money only.
    const hash = await wallet.writeContract({ address: ARC_USDC, abi: erc20Abi, functionName: "approve", args: [ARC_MESSENGER, 20_000_000n > amount ? 20_000_000n : amount] });
    if ((await arc.waitForTransactionReceipt({ hash })).status !== "success") throw new Error("Arc refused the approval.");
  }
  const leave = () => wallet.writeContract({
    address: ARC_MESSENGER, abi: MESSENGER, functionName: "depositForBurnWithHook",
    args: [burn.amount, burn.destinationDomain, burn.mintRecipient, burn.burnToken, burn.destinationCaller, burn.maxFee, burn.minFinalityThreshold, burn.hookData],
  });
  // Every vault's money leaves from one Arc account, so two transfers can pick the same number. Arc
  // refuses the second outright, which makes it safe to try again.
  let hash: Hex | undefined;
  for (let attempt = 1; !hash; attempt++) {
    try {
      hash = await leave();
    } catch (e) {
      if (attempt >= 4 || !/nonce|underpriced|already known/i.test(String((e as Error).message))) throw new Error("Arc didn't accept the transfer. Nothing was sent. Try again in a moment.");
      await new Promise((r) => setTimeout(r, 800 * attempt + Math.random() * 1200));
    }
  }
  if ((await arc.waitForTransactionReceipt({ hash })).status !== "success") throw new Error("Arc refused the transfer.");
  return hash;
}

export type Signed = { message: string; attestation: string };
/** Circle's confirmation that the money left Arc, or null if it isn't ready within `wait` ms. */
export async function attestation(hash: Hex, vault: string, wait: number): Promise<Signed | null> {
  for (const end = Date.now() + wait; ; await new Promise((r) => setTimeout(r, 1500))) {
    const r = await fetch(`https://iris-api-sandbox.circle.com/v2/messages/${ARC_DOMAIN}?transactionHash=${hash}`, { cache: "no-store" });
    if (!r.ok && r.status !== 404) throw new Error(`Circle's confirmation service answered ${r.status}.`);
    const m = r.ok ? (await r.json()).messages?.[0] : null;
    if (m?.status === "complete") {
      if (messageRecipient(m.message) !== vault) throw new Error("That transfer isn't for this vault.");
      return m;
    }
    if (Date.now() > end) return null;
  }
}

/** Circle's contract answers this when a transfer has already been delivered. It can't happen twice. */
const ALREADY_DELIVERED = 6908;

/**
 * Finish the transfer: Circle's contract creates the USDC on Stellar and hands it to the vault.
 * Resolves to null if an earlier attempt had already delivered it.
 */
export async function finishOnStellar(signer: Keypair, signed: Signed): Promise<string | null> {
  const bytes = (hex: string) => xdr.ScVal.scvBytes(Buffer.from(hex.slice(2), "hex"));
  const op = new Contract(FORWARDER).call("mint_and_forward", bytes(signed.message), bytes(signed.attestation)) as ReturnType<typeof Operation.invokeContractFunction>;
  try {
    return (await sendOp(signer, op)).hash;
  } catch (e) {
    if (e instanceof Refused && e.code === ALREADY_DELIVERED) return null;
    throw e;
  }
}
