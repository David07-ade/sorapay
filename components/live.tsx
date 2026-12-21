"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, randomId } from "@/lib/client.ts";
import { cents, dollars, txUrl, contractUrl, type VaultState, type WorkerState } from "@/lib/chain.ts";
import { plan, type Action, type Wallets } from "@/lib/plan.ts";
import type { Done } from "@/lib/server.ts";
import { Sky } from "./sky.tsx";
import { Payslip } from "./payslip.tsx";
import { Clock } from "./clock.tsx";

const NAMES = ["Ada", "Ben", "Chi"];
const PREVIEW: WorkerState[] = [500_000n, 400_000n, 600_000n].map((pay, i) => ({ address: String(i), pay, nextDue: 0, waiting: 0n, rehearsed: 0, ready: false }));
type Entry = { id: number; text: string; href?: string; bad?: boolean };
type Run = { session: string; vault: string | null; opened: boolean };
type Phase = "idle" | "running" | "waiting" | "done" | "stuck";
const STORE = "sorapay:run";

/** What the agent is about to do, in the present tense, while a step is on its way. */
function doing(a: Action | undefined, name: (address: string) => string, burning: boolean): string {
  if (burning) return "Waiting for Circle to confirm the money left Arc, then landing it on Stellar.";
  switch (a?.kind) {
    case "bring": return "Bringing money over from the Arc blockchain.";
    case "rehearse": return `Sending ${name(a.worker)} one test cent.`;
    case "pay": return `Paying ${name(a.worker)}.`;
    case "release": return `Delivering the pay that was set aside for ${name(a.worker)}.`;
    default: return "Looking at what the vault needs.";
  }
}

export function Live() {
  const [phase, setPhase] = useState<Phase>("idle");
  const [vault, setVault] = useState<VaultState | null>(null);
  const [wallets, setWallets] = useState<Wallets>({});
  const [entries, setEntries] = useState<Entry[]>([]);
  const [now, setNow] = useState("");
  const [error, setError] = useState("");
  const [approving, setApproving] = useState(false);
  const [readAt, setReadAt] = useState(0);
  const run = useRef<Run | null>(null);
  const token = useRef(0);
  const burn = useRef<string | undefined>(undefined);
  const list = useRef<string[]>([]);

  const name = useCallback((address: string) => NAMES[list.current.indexOf(address)] ?? "a worker", []);
  const say = useCallback((text: string, hash?: string, href?: string, bad?: boolean) => setEntries((e) => [...e, { id: e.length, text, href: href ?? (hash ? txUrl(hash) : undefined), bad }]), []);
  const keep = () => { try { if (run.current) sessionStorage.setItem(STORE, JSON.stringify(run.current)); } catch { /* private window */ } };

  const report = useCallback((d: Done) => {
    const a = d.action;
    if (d.error) return say(`The contract refused: ${d.error}`, d.hash, undefined, true);
    if (d.pending && burn.current !== d.pending) return say("Money left Arc.", undefined, `https://explorer.testnet.arc.io/tx/${d.pending}`);
    if (!d.hash && !d.landed) return;
    if (a.kind === "bring") say(d.from ? "Money landed in the vault on Stellar." : "The free Arc money has run out, so the vault was filled from Stellar.", d.hash);
    if (a.kind === "rehearse") say(d.delivered ? `${name(a.worker)} received a test cent.` : `${name(a.worker)}'s wallet can't receive dollars yet.`, d.hash, undefined, !d.delivered);
    if (a.kind === "pay") say(d.delivered ? `${name(a.worker)} was paid $${dollars(a.amount)}.` : `${name(a.worker)}'s $${dollars(a.amount)} was set aside, because the wallet still can't receive it.`, d.hash, undefined, !d.delivered);
    if (a.kind === "release") say(`${name(a.worker)} collected the $${dollars(a.amount)} that was set aside.`, d.hash);
  }, [name, say]);

  const loop = useCallback(async () => {
    const mine = ++token.current, alive = () => mine === token.current;
    setPhase("running");
    setError("");
    let idle = 0, hiccups = 0, state: VaultState | null = null, purses: Wallets = {};
    try {
      const r = run.current!;
      if (!r.opened) {
        setNow("Opening accounts for the business, the agent and three workers.");
        const o = await api<{ hash: string; vault: string; workers: string[] }>("/api/demo", { step: "open", session: r.session });
        if (!alive()) return;
        r.opened = true;
        keep();
        say("Opened pretend accounts for Ada, Ben and Chi. Chi's wallet can't hold dollars yet.", o.hash);
      }
      if (!r.vault) {
        setNow("Creating the payroll vault on Stellar.");
        const o = await api<{ hash: string; vault: string }>("/api/demo", { step: "vault", session: r.session });
        if (!alive()) return;
        r.vault = o.vault;
        keep();
        say("Created the payroll vault. Payday is just over a minute away.", o.hash, contractUrl(o.vault));
      }
      while (alive()) {
        const next = state ? plan(state, purses).find((a) => a.kind !== "ask") : undefined;
        const quiet = next?.kind === "wait" && !burn.current;
        if (!quiet) setNow(doing(next, name, Boolean(burn.current)));
        let out: { done: Done; vault: VaultState; wallets: Wallets };
        try {
          out = await api("/api/step", { vault: r.vault, session: r.session, burn: burn.current });
          hiccups = 0;
        } catch (e) {
          // Ask again quietly, except when money may have just left Arc: then let the visitor decide.
          if (!alive() || ++hiccups > 2 || (!burn.current && (!next || next.kind === "bring"))) throw e;
          await new Promise((f) => setTimeout(f, 2500));
          continue;
        }
        if (!alive()) return;
        list.current = out.vault.workers.map((w) => w.address);
        report(out.done);
        burn.current = out.done.pending;
        state = out.vault;
        purses = out.wallets;
        setVault(out.vault);
        setReadAt(Date.now());
        setWallets(out.wallets);
        const paid = out.vault.workers.every((w) => w.nextDue >= 1);
        if (paid && out.vault.workers.every((w) => w.waiting === 0n)) {
          setNow("");
          setPhase("done");
          try { sessionStorage.removeItem(STORE); } catch { /* private window */ }
          return;
        }
        if (out.done.action.kind === "wait") {
          if (paid) { setPhase("waiting"); setNow("Chi's pay is safe in the vault, waiting for the wallet to be ready."); return; }
          setNow(out.vault.workers.every((w) => w.ready) ? "Everyone is ready. Waiting for payday." : "Chi isn't ready. Fix it now, or let payday come and see what happens.");
          if (++idle > 60) throw new Error("Payday is taking longer than it should.");
          await new Promise((f) => setTimeout(f, 2500));
        }
      }
    } catch (e) {
      if (!alive()) return;
      setError((e as Error).message);
      setPhase("stuck");
    }
  }, [name, report, say]);

  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(STORE) ?? "null") as Run | null;
      if (saved?.vault) { run.current = saved; void loop(); }
    } catch { /* nothing to resume */ }
    return () => { token.current++; };
  }, [loop]);

  const start = () => {
    run.current = { session: randomId(), vault: null, opened: false };
    burn.current = undefined;
    list.current = [];
    try { sessionStorage.removeItem(STORE); } catch { /* private window */ }
    setVault(null);
    setEntries([]);
    void loop();
  };
  const approve = async () => {
    setApproving(true);
    setError("");
    try {
      const { hash } = await api<{ hash: string }>("/api/demo", { step: "approve", session: run.current!.session });
      say("Chi opened the link and approved dollars.", hash);
      setWallets((w) => ({ ...w, [list.current[2]]: "ready" }));
      if (phase === "waiting") void loop();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setApproving(false);
    }
  };

  const workers = vault?.workers ?? PREVIEW;
  const paid = vault ? vault.workers.filter((w) => w.nextDue >= 1).length : 0;
  const tested = vault ? vault.workers.filter((w) => w.rehearsed > 0).length : 0;
  const day = phase === "idle" ? 0.24 : phase === "done" ? 1 : Math.min(0.92, 0.26 + tested * 0.1 + paid * 0.12);
  const began = phase !== "idle";
  const beforePayday = vault && paid === 0 && vault.paydaysPassed === 0;

  return (
    <div className="hero">
      <div className="pitch">
        <h1>Payday, rehearsed.</h1>
        <p className="lead">SoraPay checks that every worker can be paid days before payday, brings the money over, and pays everyone on time. Its agent runs payroll but can never take the money.</p>
        {phase === "idle" && <button className="go" onClick={start}>Run a live payday</button>}
        {phase === "done" && <button className="go" onClick={start}>Run it again</button>}
        {phase === "stuck" && <div className="row"><button className="go" onClick={() => void loop()}>Continue</button><button className="plain" onClick={start}>Start over</button></div>}
        {(phase === "running" || phase === "waiting") && <p className="now" role="status"><span className={phase === "running" ? "pulse" : "pulse still"} aria-hidden="true" />{now}</p>}
        {phase === "done" && <p className="now" role="status">Everyone was paid. Open any line below to see it on the blockchain.</p>}
        {error && <p className="oops" role="alert">{error}</p>}
        {phase === "idle" && <p className="hint">Takes about two minutes. No wallet or sign-up. Real transactions, pretend money.</p>}
      </div>

      <Sky day={day}>
        <div className="skyline">
          <div className="skyfact"><span>In the vault</span><b>${cents(vault ? vault.available + vault.owed : 0n)}</b></div>
          <div className="skyfact end"><span>{beforePayday ? "Payday in" : "Payday"}</span><b>{beforePayday ? <Clock until={vault.nextPayday} now={vault.now} at={readAt} /> : paid ? "Today" : "Not set"}</b></div>
        </div>
        <ul className="slips">
          {workers.map((w, i) => (
            <Payslip key={w.address} name={NAMES[i]} worker={w} wallet={wallets[w.address]} began={began && vault !== null}>
              {i === 2 && vault && w.rehearsed > 0 && !w.ready && wallets[w.address] !== "ready" && (phase !== "stuck") && (
                <button className="small" onClick={() => void approve()} disabled={approving}>{approving ? "Approving…" : "Approve as Chi"}</button>
              )}
            </Payslip>
          ))}
        </ul>
      </Sky>

      {entries.length > 0 && (
        <section className="log" aria-label="What has happened">
          <h2>What has happened</h2>
          <ol>{entries.map((e) => <li key={e.id} className={e.bad ? "bad" : ""}>{e.text}{e.href && <> <a href={e.href} target="_blank" rel="noreferrer">See it</a></>}</li>)}</ol>
        </section>
      )}
    </div>
  );
}
