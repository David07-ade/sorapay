// Talking to Stellar testnet: reading a vault and calling it. Used by the server, the browser and the
// scripts, so nothing here may touch a stored secret.
import { Account, Address, Asset, Horizon, Keypair, Networks, Operation, StrKey, type Transaction, TransactionBuilder, hash as sha256, nativeToScVal, rpc, scValToNative, xdr } from "@stellar/stellar-sdk";
import { USDC_ISSUER } from "./cctp.ts";
import { patient, patiently } from "./patient.ts";

export const PASSPHRASE = Networks.TESTNET;
export const USDC = new Asset("USDC", USDC_ISSUER);
export const USDC_CONTRACT = USDC.contractId(PASSPHRASE);
// Sending is safe to repeat: the same signed transaction can only ever be carried out once.
export const soroban = patient(new rpc.Server("https://soroban-testnet.stellar.org"), ["simulateTransaction", "getAccount", "sendTransaction", "getTransaction", "getContractWasmByContractId"]);
export const horizon = new Horizon.Server("https://horizon-testnet.stellar.org");
export const txUrl = (hash: string) => `https://stellar.expert/explorer/testnet/tx/${hash}`;
export const contractUrl = (id: string) => `https://stellar.expert/explorer/testnet/contract/${id}`;

/** The rehearsal's test payment, 0.01 with 7 decimals. Must match TEST_AMOUNT in the contract. */
export const TEST_AMOUNT = 100_000n;

/** What the contract's refusals mean, in plain words. The numbers match `Error` in lib.rs. */
export const REFUSALS: Record<number, string> = {
  1: "That address isn't on the payroll.",
  2: "It isn't payday for this worker, or they've already been paid.",
  3: "There isn't enough money that isn't already owed to workers.",
  4: "The amount must be more than zero.",
  5: "Paydays must be some time apart.",
  6: "The payroll is full.",
  7: "This worker is still owed pay, so they can't be changed or removed yet.",
  8: "This wallet already passed its rehearsal for this payday.",
  9: "No pay is waiting for this worker.",
  10: "The owner has paused the agent.",
};

export class Refused extends Error {
  /** The contract's error number, or null when it refused because the wrong person asked. */
  code: number | null;
  hash: string | null;
  constructor(code: number | null, hash: string | null = null) {
    super(code === null ? "Only the business owner can do that." : (REFUSALS[code] ?? `The contract refused (${code}).`));
    this.name = "Refused";
    this.code = code;
    this.hash = hash;
  }
}

export const arg = {
  address: (a: string) => new Address(a).toScVal(),
  amount: (n: bigint) => nativeToScVal(n, { type: "i128" }),
  time: (n: number) => nativeToScVal(BigInt(n), { type: "u64" }),
  flag: (b: boolean) => nativeToScVal(b),
  workers: (list: Array<{ address: string; pay: bigint }>) => nativeToScVal(list.map((w) => [new Address(w.address), nativeToScVal(w.pay, { type: "i128" })])),
};

const contractCode = (text: string) => {
  const m = /Error\(Contract, #(\d+)\)/.exec(text);
  return m ? Number(m[1]) : null;
};

/** The blockchain's own clock, in seconds. A computer's clock can be a minute or more off. */
export async function ledgerTime(): Promise<number> {
  return Date.parse((await patiently(() => horizon.ledgers().order("desc").limit(1).call())).records[0].closed_at) / 1000;
}

/** Nothing SoraPay does should cost more than 2 XLM in fees. Anything above this is a bug, not a price. */
export const MAX_FEE = 20_000_000;

type Op = xdr.Operation;
/** Anything that can sign: a key held here, or a wallet the person connected, which signs in its own window. */
export type Signer = Keypair | { publicKey(): string; signTx(tx: Transaction): Promise<Transaction> };
/** Sign `tx` with `signer`, and return the signed transaction (a wallet hands back a new one). */
export async function signWith(signer: Signer, tx: Transaction): Promise<Transaction> {
  if ("signTx" in signer) return signer.signTx(tx);
  tx.sign(signer);
  return tx;
}
/**
 * Simulate, sign and send one contract operation. A refusal by the contract becomes `Refused`.
 * Two requests can race for the same account's sequence number, so that one case is retried.
 */
export async function sendOp(signer: Signer, op: Op, maxFee = MAX_FEE): Promise<{ hash: string; value: unknown }> {
  for (let attempt = 1; ; attempt++) {
    const tx = new TransactionBuilder(await soroban.getAccount(signer.publicKey()), { fee: "200000", networkPassphrase: PASSPHRASE }).addOperation(op).setTimeout(90).build();
    const sim = await soroban.simulateTransaction(tx);
    if (rpc.Api.isSimulationError(sim)) {
      const code = contractCode(sim.error);
      if (code !== null) throw new Refused(code);
      throw new Error("Stellar could not run this: " + sim.error.slice(0, 200));
    }
    if (Number(sim.minResourceFee) > maxFee) throw new Error(`This would cost ${(Number(sim.minResourceFee) / 1e7).toFixed(1)} XLM in fees, which is far too much, so it wasn't sent.`);
    const ready = await signWith(signer, rpc.assembleTransaction(tx, sim).build());
    const sent = await soroban.sendTransaction(ready);
    if (sent.status === "TRY_AGAIN_LATER" || (sent.status === "ERROR" && sent.errorResult?.result.type === "txBadSeq")) {
      if (attempt >= 4) throw new Error("Stellar is busy. Try again in a moment.");
      await new Promise((r) => setTimeout(r, 1000 * attempt + Math.random() * 1500));
      continue;
    }
    if (sent.status === "ERROR") throw new Error(`Stellar rejected the transaction (${sent.errorResult?.result.type ?? "no reason given"}).`);
    const done = await outcome(ready, sent.hash, 45);
    // Another request took this one's number, so it can never happen. Look again and start afresh.
    if (done === "clash") {
      if (attempt >= 4) throw new Error("Stellar is busy. Try again in a moment.");
      continue;
    }
    if (done.status === "SUCCESS") return { hash: sent.hash, value: done.returnValue ? scValToNative(done.returnValue) : undefined };
    if (done.status === "FAILED") throw new Refused(null, sent.hash);
    throw new Error("Stellar is taking a long time to confirm. Try again in a moment.");
  }
}

/**
 * Wait up to about `seconds` for a transaction. Two servers may each accept one with the same number, and
 * only one can win: if the account has moved on without this one, it lost, and "clash" says so early.
 */
async function outcome(tx: Transaction, hash: string, seconds: number) {
  const wait = (attempts: number) => soroban.pollTransaction(hash, { attempts, sleepStrategy: () => 1000 });
  const done = await wait(6);
  if (done.status !== "NOT_FOUND") return done;
  const passed = BigInt((await soroban.getAccount(tx.source)).sequenceNumber()) >= BigInt(tx.sequence);
  const later = await wait(passed ? 3 : seconds - 6);
  return later.status === "NOT_FOUND" && passed ? "clash" as const : later;
}

/** Send a finished, signed transaction and wait for it. Resolves to "clash" if its number was taken. */
export async function submit(tx: Transaction): Promise<string> {
  const sent = await soroban.sendTransaction(tx);
  if (sent.status === "TRY_AGAIN_LATER" || (sent.status === "ERROR" && sent.errorResult?.result.type === "txBadSeq")) return "clash";
  if (sent.status === "ERROR") throw new Error(`Stellar rejected the transaction (${sent.errorResult?.result.type ?? "no reason given"}).`);
  const done = await outcome(tx, sent.hash, 45);
  if (done === "clash") return "clash";
  if (done.status === "SUCCESS") return sent.hash;
  throw new Error(done.status === "FAILED" ? "Stellar could not carry out the transaction." : "Stellar is taking a long time to confirm. Try again in a moment.");
}

export const call = (signer: Signer, contract: string, fn: string, args: xdr.ScVal[] = []) =>
  sendOp(signer, Operation.invokeContractFunction({ contract, function: fn, args }));

/** Run a read-only function without sending anything. */
export async function view<T>(contract: string, fn: string, args: xdr.ScVal[] = []): Promise<T> {
  const nobody = new Account("GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF", "0");
  const tx = new TransactionBuilder(nobody, { fee: "100", networkPassphrase: PASSPHRASE }).addOperation(Operation.invokeContractFunction({ contract, function: fn, args })).setTimeout(30).build();
  const sim = await soroban.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim) || !sim.result) throw new Error(`Could not read ${fn} from ${contract}.`);
  return scValToNative(sim.result.retval) as T;
}

export type WorkerState = { address: string; pay: bigint; nextDue: number; waiting: bigint; rehearsed: number; ready: boolean };
export type VaultState = {
  id: string; owner: string; agent: string; paused: boolean; firstPayday: number; interval: number;
  now: number; nextPayday: number; paydaysPassed: number; available: bigint; owed: bigint; workers: WorkerState[];
};

type Terms = Pick<VaultState, "id" | "owner" | "agent" | "paused" | "firstPayday" | "interval" | "now" | "nextPayday" | "workers">;
/**
 * Work out what is owed and what is free from one agreed moment. The contract has its own `owed` and
 * `available`, but asking for them separately can catch the vault half before and half after payday,
 * which once made the agent bring money it didn't need.
 */
export function settle(terms: Terms, balance: bigint): VaultState {
  const paydaysPassed = Math.round((terms.nextPayday - terms.firstPayday) / terms.interval);
  const owed = terms.workers.reduce((sum, w) => sum + w.waiting + w.pay * BigInt(Math.max(0, paydaysPassed - w.nextDue)), 0n);
  return { ...terms, paydaysPassed, owed, available: balance - owed };
}

export async function readVault(id: string): Promise<VaultState> {
  type Config = { owner: string; agent: string; token: string; paused: boolean; first_payday: bigint; interval: bigint };
  type Raw = { pay: bigint; next_due: number; waiting: bigint; rehearsed: number; ready: boolean };
  const [config, list, nextPayday, now] = await Promise.all([view<Config>(id, "config"), view<string[]>(id, "workers"), view<bigint>(id, "next_payday"), ledgerTime()]);
  const [balance, workers] = await Promise.all([
    view<bigint>(config.token, "balance", [arg.address(id)]),
    Promise.all(list.map(async (address) => {
      const w = await view<Raw>(id, "worker", [arg.address(address)]);
      return { address, pay: w.pay, nextDue: w.next_due, waiting: w.waiting, rehearsed: w.rehearsed, ready: w.ready };
    })),
  ]);
  return settle({ id, owner: config.owner, agent: config.agent, paused: config.paused, firstPayday: Number(config.first_payday), interval: Number(config.interval), now, nextPayday: Number(nextPayday), workers }, balance);
}

/** Can this wallet hold the payroll dollar? "missing" means the account does not exist yet. */
export async function walletStatus(address: string): Promise<"ready" | "not-approved" | "missing"> {
  try {
    const account = await patiently(() => horizon.loadAccount(address));
    const line = account.balances.find((b) => "asset_issuer" in b && b.asset_issuer === USDC_ISSUER && b.asset_code === "USDC");
    return line ? "ready" : "not-approved";
  } catch (e) {
    if ((e as { response?: { status?: number } }).response?.status === 404) return "missing";
    throw e;
  }
}

/** Seven-decimal units as dollars: 1500000n -> "0.15". */
export function dollars(units: bigint): string {
  const sign = units < 0n ? "-" : "", n = units < 0n ? -units : units;
  const cents = (n % 10_000_000n).toString().padStart(7, "0").replace(/0+$/, "").padEnd(2, "0");
  return `${sign}${(n / 10_000_000n).toLocaleString("en-US")}.${cents}`;
}

/** Dollars and cents, rounded down, for totals where a fraction of a cent is only noise. */
export const cents = (units: bigint) => dollars((units / 100_000n) * 100_000n);

/** Typed dollars as seven-decimal units, or null if it isn't a plain positive amount. */
export function parseDollars(text: string): bigint | null {
  const m = /^\$?(\d{1,9})(?:\.(\d{1,7}))?$/.exec(text.trim().replace(/,/g, ""));
  if (!m) return null;
  const units = BigInt(m[1]) * 10_000_000n + BigInt((m[2] ?? "").padEnd(7, "0"));
  return units > 0n ? units : null;
}

/** The address a contract will have, known before it is created. */
export function contractAddress(deployer: string, salt: Uint8Array): string {
  const preimage = xdr.HashIdPreimage.envelopeTypeContractId(new xdr.HashIdPreimageContractId({
    networkId: sha256(Buffer.from(PASSPHRASE)),
    contractIdPreimage: xdr.ContractIdPreimage.contractIdPreimageFromAddress(new xdr.ContractIdPreimageFromAddress({ address: new Address(deployer).toScAddress(), salt: Buffer.from(salt) })),
  }));
  return StrKey.encodeContract(sha256(preimage.toXDR()));
}
