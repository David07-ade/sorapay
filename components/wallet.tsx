"use client";
import { useEffect, useState } from "react";
import { Keypair, type Transaction, TransactionBuilder } from "@stellar/stellar-sdk";
import { api, remember, savedWallet, saveWallet, type Role } from "@/lib/client.ts";
import { PASSPHRASE, type Signer, signWith, submit } from "@/lib/chain.ts";

const CHANGED = "sorapay:wallet";
/** A wallet the person connected: Freighter, xBull, Albedo and so on. It holds its own keys; SoraPay only asks it to sign. */
export type Own = { address: string; id: string; name: string };

/** The wallet kit is large, so it loads only when someone connects or signs. */
async function kit() {
  const [{ StellarWalletsKit }, { defaultModules }, { Networks }, { SwkAppDarkTheme, SwkAppLightTheme }] = await Promise.all([
    import("@creit.tech/stellar-wallets-kit"), import("@creit.tech/stellar-wallets-kit/modules/utils"),
    import("@creit.tech/stellar-wallets-kit/types"), import("@creit.tech/stellar-wallets-kit/types"),
  ]);
  const w = window as unknown as { __swk?: boolean };
  if (!w.__swk) {
    // The wallets most Stellar users have, best known first. Varial is Freighter's new name.
    const order = ["varial", "albedo", "xbull", "lobstr", "hana", "rabet"];
    const modules = defaultModules({ filterBy: (m) => order.includes(m.productId) }).sort((a, b) => order.indexOf(a.productId) - order.indexOf(b.productId));
    StellarWalletsKit.init({ modules, network: Networks.TESTNET, authModal: { showInstallLabel: true } });
    w.__swk = true;
  }
  StellarWalletsKit.setTheme(document.documentElement.dataset.theme === "dark" ? SwkAppDarkTheme : SwkAppLightTheme);
  return StellarWalletsKit;
}

/** What a wallet's refusal means, in words a person can act on. */
function plain(e: unknown): Error {
  const m = String((e as { message?: string })?.message ?? e ?? "");
  if (/reject|declin|denied|cancel|closed|abort/i.test(m)) return new Error("You said no in your wallet, so nothing was sent.");
  if (/network|passphrase/i.test(m)) return new Error("Your wallet is on a different Stellar network. Switch it to Testnet, then try again.");
  return new Error(m ? `Your wallet couldn't sign: ${m}` : "Your wallet couldn't sign. Try again.");
}

/** Lets a connected wallet sign. Tests can stand in for the wallet with `window.__sorapaySign`. */
function ownSigner(own: Own): Signer {
  return {
    publicKey: () => own.address,
    async signTx(tx: Transaction) {
      const fake = (window as unknown as { __sorapaySign?: (xdr: string) => Promise<string> }).__sorapaySign;
      let signed: string;
      try {
        if (fake) signed = await fake(tx.toXDR());
        else {
          const k = await kit();
          k.setWallet(own.id);
          ({ signedTxXdr: signed } = await k.signTransaction(tx.toXDR(), { networkPassphrase: PASSPHRASE, address: own.address }));
        }
      } catch (e) { throw plain(e); }
      return TransactionBuilder.fromXDR(signed, PASSPHRASE) as Transaction;
    },
  };
}

const ownWallet = () => remember<Own>("own-wallet");
const changed = () => window.dispatchEvent(new Event(CHANGED));

/** Open the wallet picker and remember what the person connected. */
export async function connectOwn(): Promise<Own> {
  const k = await kit();
  let address: string;
  try { ({ address } = await k.authModal()); } catch (e) { throw plain(e); }
  const m = k.selectedModule;
  const own = { address, id: m.productId, name: m.productName };
  remember("own-wallet", own);
  changed();
  return own;
}

/** Forget the connected wallet. The test wallets in this browser stay, so the app goes back to them. */
export async function disconnectOwn() {
  try { localStorage.removeItem("sorapay:own-wallet"); } catch { /* private window */ }
  if ((window as unknown as { __swk?: boolean }).__swk) await (await kit()).disconnect().catch(() => {});
  changed();
}

/**
 * The wallet this browser uses for a role. A connected wallet does both jobs; without one, the business
 * and the worker each keep their own test wallet, so one person can pay themselves. `undefined` until looked up.
 */
export function useWallet(role: Role) {
  const [wallet, setWallet] = useState<Signer | null | undefined>(undefined);
  const [own, setOwn] = useState<Own | null>(null);
  useEffect(() => {
    const look = () => {
      const o = ownWallet();
      setOwn(o);
      if (o) return setWallet(ownSigner(o));
      const secret = savedWallet(role);
      try { setWallet(secret ? Keypair.fromSecret(secret) : null); } catch { setWallet(null); }
    };
    look();
    // The menu and the page both show the wallet, so a change has to reach both.
    window.addEventListener(CHANGED, look);
    return () => window.removeEventListener(CHANGED, look);
  }, [role]);
  const make = () => {
    const k = Keypair.random();
    saveWallet(role, k.secret());
    changed();
    return k;
  };
  return { wallet, own, make };
}

/** The test wallet kept for a role, even while a connected wallet is in use. */
export const testWallet = (role: Role) => { const s = savedWallet(role); try { return s ? Keypair.fromSecret(s) : null; } catch { return null; } };

/**
 * Let a wallet receive dollars. SoraPay pays the deposit; this wallet signs here, in the browser. Every
 * deposit comes from one SoraPay account, so people approving at the same moment can collide: Stellar
 * takes one and turns the others away untouched, and those simply ask for a fresh transaction.
 */
export async function approveDollars(wallet: Signer): Promise<string | null> {
  for (let attempt = 1; attempt <= 6; attempt++) {
    const { transaction } = await api<{ transaction: string | null }>("/api/approve", { worker: wallet.publicKey() });
    if (!transaction) return null;
    const tx = await signWith(wallet, TransactionBuilder.fromXDR(transaction, PASSPHRASE) as Transaction);
    const hash = await submit(tx).catch(() => "clash");
    if (hash !== "clash") return hash;
    await new Promise((r) => setTimeout(r, 400 * attempt + Math.random() * 1400));
  }
  throw new Error("Stellar didn't accept the approval. Try again.");
}

export function Copy({ text, label = "Copy" }: { text: string; label?: string }) {
  const [done, setDone] = useState("");
  return (
    <button type="button" className="small plain" onClick={async () => {
      try { await navigator.clipboard.writeText(text); setDone("Copied"); } catch { setDone("Couldn't copy"); }
      setTimeout(() => setDone(""), 1800);
    }}>{done || label}</button>
  );
}
