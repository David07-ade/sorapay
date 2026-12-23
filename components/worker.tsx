"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api, short } from "@/lib/client.ts";
import { dollars, txUrl, type VaultState } from "@/lib/chain.ts";
import type { Wallets } from "@/lib/plan.ts";
import type { Done } from "@/lib/server.ts";
import { approveDollars, useWallet } from "./wallet.tsx";

type Loaded = { vault: VaultState; wallets: Wallets };
export const day = (seconds: number) => new Date(seconds * 1000).toLocaleString("en-GB", { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" });

export function WorkerView({ vault, worker }: { vault: string; worker: string }) {
  const { wallet } = useWallet("worker");
  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState<{ text: string; hash?: string } | null>(null);
  const load = useCallback(() => api<Loaded>(`/api/vault/${vault}`).then((d) => { setData(d); setError(""); }, (e: Error) => setError(e.message)), [vault]);
  useEffect(() => { void load(); }, [load]);

  if (!data) return error ? <><h1>We couldn&rsquo;t open this.</h1><p className="oops" role="alert">{error}</p><button className="go" onClick={() => void load()}>Try again</button></> : <p className="now" role="status"><span className="pulse" aria-hidden="true" />Looking up your pay.</p>;
  const me = data.vault.workers.find((w) => w.address === worker);
  if (!me) return <><h1>This wallet isn&rsquo;t on the payroll.</h1><p className="lead">Ask whoever pays you to check the address {short(worker)}.</p></>;
  const ready = data.wallets[worker] === "ready", mine = wallet?.publicKey() === worker;

  const approve = async () => {
    setBusy("approve");
    setError("");
    try {
      const hash = await approveDollars(wallet!);
      setNote({ text: "Your wallet can receive dollars now.", hash: hash ?? undefined });
      // Known to be ready, whatever Stellar's public records still say for the next few seconds.
      await load();
      setData((d) => d && { ...d, wallets: { ...d.wallets, [worker]: "ready" } });
    } catch (e) { setError((e as Error).message); } finally { setBusy(""); }
  };
  const collect = async () => {
    setBusy("collect");
    setError("");
    try {
      // The agent delivers waiting pay itself; asking it to look now just saves the wait.
      for (let i = 0; i < 8; i++) {
        const { done } = await api<{ done: Done }>("/api/step", { vault });
        if (done.action.kind === "release" && "worker" in done.action && done.action.worker === worker) { setNote({ text: "Your pay has arrived.", hash: done.hash }); break; }
        if (["wait", "ask", "paused"].includes(done.action.kind)) break;
      }
      await load();
    } catch (e) { setError((e as Error).message); } finally { setBusy(""); }
  };

  return (
    <>
      <h1>{me.waiting > 0n ? `$${dollars(me.waiting)} is waiting for you.` : ready ? "You're ready to be paid." : "One tap before you can be paid."}</h1>
      <p className="lead">{me.waiting > 0n ? "It was set aside because your wallet couldn't receive it on payday. Nobody else can take it, including the business." : `$${dollars(me.pay)} is due on ${day(data.vault.nextPayday)}.`}</p>
      {!ready && (mine ? <button className="go" onClick={() => void approve()} disabled={Boolean(busy)}>{busy ? "Approving…" : "Let my wallet receive dollars"}</button>
        : <p className="card">Open this link in the browser where you made your wallet, {short(worker)}, or connect that wallet here. It needs to say yes before dollars can arrive. <Link href="/app/wallet">Go to my wallet</Link></p>)}
      {ready && me.waiting > 0n && <button className="go" onClick={() => void collect()} disabled={Boolean(busy)}>{busy ? "Collecting…" : `Collect $${dollars(me.waiting)}`}</button>}
      {note && <p className="good" role="status">{note.text} {note.hash && <a href={txUrl(note.hash)} target="_blank" rel="noreferrer">See it</a>}</p>}
      {error && <p className="oops" role="alert">{error}</p>}
    </>
  );
}
