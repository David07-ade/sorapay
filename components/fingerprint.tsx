"use client";
import { useRef, useState } from "react";
import { soroban } from "@/lib/chain.ts";

const FILE = "https://raw.githubusercontent.com/David07-ade/sorapay/contract-build/SHA256SUMS";
type Result = { stellar: string; github: string };

/** Fetches both fingerprints in the visitor's own browser, so our server has no say in the answer. */
export function Fingerprint({ vault }: { vault: string }) {
  const [shown, setShown] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = useRef(0);

  const check = async () => {
    const mine = ++run.current;
    setBusy(true);
    setError("");
    setResult(null);
    setShown(0);
    try {
      const [wasm, sums] = await Promise.all([soroban.getContractWasmByContractId(vault), fetch(FILE, { cache: "no-store" }).then((r) => { if (!r.ok) throw new Error("GitHub"); return r.text(); })]);
      const digest = await crypto.subtle.digest("SHA-256", new Uint8Array(wasm));
      const stellar = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join(""), github = sums.trim().split(/\s+/)[0];
      if (mine !== run.current) return;
      setResult({ stellar, github });
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) setShown(64);
      else for (let i = 1; i <= 64 && mine === run.current; i++) { setShown(i); await new Promise((r) => setTimeout(r, 24)); }
    } catch {
      setError("Stellar or GitHub didn't answer. Try again in a moment.");
    }
    if (mine === run.current) setBusy(false);
  };

  const finished = result !== null && shown === 64, same = result?.stellar === result?.github;
  const row = (title: string, mine?: string, other?: string) => (
    <div className="print-row">
      <h3>{title}</h3>
      <p className="sr">{finished ? mine : "Not checked yet"}</p>
      <div className="print" aria-hidden="true">{Array.from({ length: 64 }, (_, i) => { const on = mine && i < shown; return <i key={i} className={on ? (mine[i] === other?.[i] ? "hit" : "miss") : ""}>{on ? mine[i] : "·"}</i>; })}</div>
    </div>
  );
  return (
    <div className="prints">
      {row("The program running on Stellar", result?.stellar, result?.github)}
      {row("The file GitHub built from our code", result?.github, result?.stellar)}
      <div className="row">
        <button className="go" onClick={() => void check()} disabled={busy}>{busy ? "Comparing…" : finished ? "Check again" : "Compare them now"}</button>
        <p role="status" className={finished ? (same ? "good" : "oops") : "hint"}>{finished ? (same ? "All 64 characters match. It's the same program." : "They're different. GitHub has a different build from the one on Stellar.") : "Your browser asks Stellar and GitHub directly. Our server isn't involved."}</p>
      </div>
      {error && <p className="oops" role="alert">{error}</p>}
    </div>
  );
}
