"use client";
import { useEffect, useState } from "react";
import { Keypair, type Transaction, TransactionBuilder } from "@stellar/stellar-sdk";
import { api, savedWallet, saveWallet, type Role } from "@/lib/client.ts";
import { PASSPHRASE, submit } from "@/lib/chain.ts";

const CHANGED = "sorapay:wallet";
/** This browser's test wallet. `undefined` until it has been looked up. */
export function useWallet(role: Role) {
  const [wallet, setWallet] = useState<Keypair | null | undefined>(undefined);
  useEffect(() => {
    const look = () => {
      const secret = savedWallet(role);
      try { setWallet(secret ? Keypair.fromSecret(secret) : null); } catch { setWallet(null); }
    };
    look();
    // The menu and the page both show the wallet, so making one has to reach both.
    window.addEventListener(CHANGED, look);
    return () => window.removeEventListener(CHANGED, look);
  }, [role]);
  const make = () => {
    const k = Keypair.random();
    saveWallet(role, k.secret());
    window.dispatchEvent(new Event(CHANGED));
    return k;
  };
  return { wallet, make };
}

/** Let a wallet receive dollars. SoraPay pays the deposit; this wallet signs here, in the browser. */
export async function approveDollars(wallet: Keypair): Promise<string | null> {
  const { transaction } = await api<{ transaction: string | null }>("/api/approve", { worker: wallet.publicKey() });
  if (!transaction) return null;
  const tx = TransactionBuilder.fromXDR(transaction, PASSPHRASE) as Transaction;
  tx.sign(wallet);
  try {
    const hash = await submit(tx);
    if (hash !== "clash") return hash;
  } catch { /* say so below */ }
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
