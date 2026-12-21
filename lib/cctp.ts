// Moving USDC from Arc Testnet to Stellar Testnet with Circle's CCTP, plus the checks that stop a
// transfer whose settings would lose the money.
//
// Circle's documentation says that if mintRecipient or destinationCaller is anything other than the
// CctpForwarder contract, "funds become permanently stuck and cannot be recovered". So the burn
// parameters are built in one place, and checkBurn() re-derives what they mean before signing.
import { StrKey } from "@stellar/stellar-sdk";
import { hexToBytes, bytesToHex, type Hex } from "viem";

export const STELLAR_DOMAIN = 27;
export const ARC_DOMAIN = 26;
export const FORWARDER = "CA66Q2WFBND6V4UEB7RD4SAXSVIWMD6RA4X3U32ELVFGXV5PJK4T4VSZ";
export const ARC_MESSENGER: Hex = "0x8FE6B999Dc680CcFDD5Bf7EB0974218be2542DAA";
export const ARC_USDC: Hex = "0x3600000000000000000000000000000000000000";
export const USDC_ISSUER = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5";

export type Burn = {
  amount: bigint; // 6 decimals, as on every CCTP chain except Stellar (7)
  destinationDomain: number;
  mintRecipient: Hex;
  burnToken: Hex;
  destinationCaller: Hex;
  maxFee: bigint;
  minFinalityThreshold: number;
  hookData: Hex;
};

const forwarderBytes32 = () => bytesToHex(StrKey.decodeContract(FORWARDER));

/** Hook data: 24 reserved zero bytes, uint32 version 0, uint32 length, then the recipient address as text. */
export function encodeHook(recipient: string): Hex {
  const text = new TextEncoder().encode(recipient);
  const out = new Uint8Array(32 + text.length);
  new DataView(out.buffer).setUint32(28, text.length);
  out.set(text, 32);
  return bytesToHex(out);
}

/** The recipient written in hook data, or null if it is not laid out as the forwarder expects. */
export function decodeHook(hook: Hex): string | null {
  const b = hexToBytes(hook);
  if (b.length < 32 || b.subarray(0, 28).some((x) => x !== 0)) return null;
  const length = new DataView(b.buffer, b.byteOffset).getUint32(28);
  return b.length === 32 + length ? new TextDecoder().decode(b.subarray(32)) : null;
}

export function buildBurn(amount: bigint, recipient: string, maxFee = 500n): Burn {
  const forwarder = forwarderBytes32();
  return {
    amount, destinationDomain: STELLAR_DOMAIN, mintRecipient: forwarder, burnToken: ARC_USDC,
    destinationCaller: forwarder, maxFee, minFinalityThreshold: 2000, hookData: encodeHook(recipient),
  };
}

/** Everything wrong with a burn, in plain words. Only an empty list may be signed. */
export function checkBurn(burn: Burn, treasury: string): string[] {
  const problems: string[] = [];
  const forwarder = forwarderBytes32();
  const same = (a: Hex, b: Hex) => a.toLowerCase() === b.toLowerCase();
  if (burn.amount <= 0n) problems.push("The amount must be more than zero.");
  if (burn.maxFee >= burn.amount) problems.push("The fee limit is as large as the transfer.");
  if (burn.destinationDomain !== STELLAR_DOMAIN) problems.push("The destination is not Stellar.");
  if (!same(burn.burnToken, ARC_USDC)) problems.push("The token being sent is not USDC.");
  if (!same(burn.mintRecipient, forwarder)) problems.push("The receiving contract is wrong: the money would be stuck for good.");
  if (!same(burn.destinationCaller, forwarder)) problems.push("The finishing contract is wrong: the money would be stuck for good.");
  const recipient = decodeHook(burn.hookData);
  if (recipient === null) problems.push("The final address is not written the way Stellar's side reads it.");
  else if (!StrKey.isValidEd25519PublicKey(recipient) && !StrKey.isValidContract(recipient)) problems.push("The final address is not a valid Stellar address.");
  else if (recipient !== treasury) problems.push("The final address is not this business's own treasury.");
  return problems;
}

/** CCTP counts 6 decimals; Stellar USDC has 7. */
export const toStellarUnits = (sixDecimals: bigint) => sixDecimals * 10n;

/**
 * Who a finished CCTP message pays. Hook data starts 376 bytes in: a 148-byte message header, then a
 * 228-byte burn message.
 */
export function messageRecipient(message: string): string | null {
  const start = 2 + 376 * 2;
  return message.length > start ? decodeHook(`0x${message.slice(start)}`) : null;
}
