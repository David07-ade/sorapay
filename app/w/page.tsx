"use client";
import { useState } from "react";
import { Copy, approveDollars, useWallet } from "@/components/wallet.tsx";
import { txUrl } from "@/lib/chain.ts";

export default function NewWorker() {
  const { wallet, make } = useWallet("worker");
  const [state, setState] = useState<"" | "busy" | "ready">("");
  const [hash, setHash] = useState<string | null>(null);
  const [error, setError] = useState("");
  const go = async () => {
    setState("busy");
    setError("");
    try {
      setHash(await approveDollars(wallet ?? make()));
      setState("ready");
    } catch (e) { setError((e as Error).message); setState(""); }
  };
  return (
    <div className="page narrow">
      <h1>Get ready to be paid.</h1>
      <p className="lead">Make a wallet in this browser, let it receive dollars, and send the address to whoever pays you. It&rsquo;s for test money only.</p>
      {wallet !== undefined && state !== "ready" && <button className="go" onClick={() => void go()} disabled={state === "busy"}>{state === "busy" ? "Setting it up…" : wallet ? "Let my wallet receive dollars" : "Make my wallet"}</button>}
      {error && <p className="oops" role="alert">{error}</p>}
      {wallet && (
        <div className="card">
          <p className="label">Your wallet address</p>
          <p className="address">{wallet.publicKey()}</p>
          <p className="row"><Copy text={wallet.publicKey()} label="Copy address" />{state === "ready" && <span className="good">Ready to receive dollars{hash && <> (<a href={txUrl(hash)} target="_blank" rel="noreferrer">see it</a>)</>}</span>}</p>
        </div>
      )}
    </div>
  );
}
