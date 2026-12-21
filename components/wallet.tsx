"use client";
import { useEffect, useState } from "react";
import { Keypair, TransactionBuilder } from "@stellar/stellar-sdk";
import { api, savedWallet, saveWallet } from "@/lib/client.ts";
import { PASSPHRASE, submit } from "@/lib/chain.ts";

/** This browser's test wallet. `undefined` until it has been looked up. */
export function useWallet() {
  const [wallet, setWallet] = useState<Keypair | null | undefined>(undefined);
  useEffect(() => {
    const secret = savedWallet();
    try { setWallet(secret ? Keypair.fromSecret(secret) : null); } catch { setWallet(null); }
  }, []);
  const make = () => {
    const k = Keypair.random();
    saveWallet(k.secret());
    setWallet(k);
    return k;
  };
  return { wallet, make };
}

/** Let a wallet receive dollars. SoraPay pays the deposit; this wallet signs here, in the browser. */
export async function approveDollars(wallet: Keypair): Promise<string | null> {
  const { transaction } = await api<{ transaction: string | null }>("/api/approve", { worker: wallet.publicKey() });
  if (!transaction) return null;
  const tx = TransactionBuilder.fromXDR(transaction, PASSPHRASE);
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
