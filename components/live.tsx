"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, randomId } from "@/lib/client.ts";
import { REFUSALS, cents, dollars, txUrl, contractUrl, type VaultState, type WorkerState } from "@/lib/chain.ts";
import { plan, type Action, type Wallets } from "@/lib/plan.ts";
import type { Done } from "@/lib/server.ts";
import { Town, type Flight, type House } from "./town.tsx";
import { Payslip, look } from "./payslip.tsx";
import { Clock } from "./clock.tsx";

const NAMES = ["Ada", "Ben", "Chi"];
const PREVIEW: WorkerState[] = [500_000n, 400_000n, 600_000n].map((pay, i) => ({ address: String(i), pay, nextDue: 0, waiting: 0n, rehearsed: 0, ready: false }));
type Entry = { id: number; text: string; href?: string; bad?: boolean };
type Run = { session: string; vault: string | null; opened: boolean };
/** Refusals that only mean an earlier request, from before a refresh, had already done the job. */
const ALREADY_DONE = [REFUSALS[2], REFUSALS[8], REFUSALS[9]];
type Phase = "idle" | "running" | "waiting" | "done" | "stuck";
const STORE = "sorapay:run";

/** Something in the air. `before` is how its house looked at take-off, shown until it lands. */
type Launch = { key: string; kind: Flight["kind"]; to: number; bounce?: boolean; at: number; landed?: number; from?: number; before?: House };
/** A balloon can't know how long Circle will take, so it slows as it nears the vault and waits for word. */
const drift = (ms: number) => 0.82 * (1 - Math.exp(-ms / 9000));
const progress = (l: Launch, now: number) => (l.kind !== "balloon" ? (now - l.at) / 1700 : l.landed ? (l.from ?? 0) + ((now - l.landed) / 1100) * (1 - (l.from ?? 0)) : drift(now - l.at));

/** The flights in the air, redrawn every frame only while there are any. */
function useFlights() {
  const [air, setAir] = useState<Launch[]>([]);
  const [now, setNow] = useState(0);
  const busy = air.length > 0;
  useEffect(() => {
    if (!busy) return;
    let frame = 0;
    const tick = () => {
      const t = performance.now();
      setNow(t);
      setAir((all) => (all.some((l) => progress(l, t) >= 1) ? all.filter((l) => progress(l, t) < 1) : all));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [busy]);
  const launch = useCallback((l: Omit<Launch, "at" | "key">) => { const at = performance.now(); setNow(at); setAir((all) => [...all, { ...l, at, key: `${l.kind}${l.to}${at}` }]); }, []);
  const land = useCallback(() => { const t = performance.now(); setAir((all) => all.map((l) => (l.kind === "balloon" && !l.landed ? { ...l, landed: t, from: drift(t - l.at) } : l))); }, []);
  const clear = useCallback(() => setAir([]), []);
  return { air, now, launch, land, clear };
}
const houseOf = (w: WorkerState | undefined, wallet?: string): House => (!w ? "dark" : w.waiting > 0n ? "held" : w.nextDue >= 1 ? "paid" : w.ready ? "lit" : w.rehearsed > 0 && wallet !== "ready" ? "warn" : "dark");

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
  const approved = useRef(false);
  const resting = useRef(false); // the agent has stopped, and only Chi's approval can start it again
  const seen = useRef<House[]>(["dark", "dark", "dark"]);
  const { air, now: moment, launch, land, clear } = useFlights();

  const name = useCallback((address: string) => NAMES[list.current.indexOf(address)] ?? "a worker", []);
  const say = useCallback((text: string, hash?: string, href?: string, bad?: boolean) => setEntries((e) => [...e, { id: e.length, text, href: href ?? (hash ? txUrl(hash) : undefined), bad }]), []);
  const keep = () => { try { if (run.current) sessionStorage.setItem(STORE, JSON.stringify(run.current)); } catch { /* private window */ } };

  const report = useCallback((d: Done) => {
    const a = d.action, to = "worker" in a ? list.current.indexOf(a.worker) : 0, before = seen.current[to];
    if (d.error && ALREADY_DONE.includes(d.error)) return;
    if (d.error) return say(`The contract refused: ${d.error}`, d.hash, undefined, true);
    if (d.pending && burn.current !== d.pending) { launch({ kind: "balloon", to: 0 }); return say("Money left Arc.", undefined, `https://explorer.testnet.arc.io/tx/${d.pending}`); }
    if (!d.hash && !d.landed) return;
    if (a.kind === "bring") land();
    if (a.kind === "rehearse") launch({ kind: "cent", to, bounce: !d.delivered, before });
    if ((a.kind === "pay" && d.delivered) || a.kind === "release") launch({ kind: "pay", to, before });
    if (a.kind === "bring") say(d.from ? "Money landed in the vault on Stellar." : "The free Arc money has run out, so the vault was filled from Stellar.", d.hash);
    if (a.kind === "rehearse") say(d.delivered ? `${name(a.worker)} received a test cent.` : `${name(a.worker)}'s test cent bounced. The wallet couldn't receive dollars yet.`, d.hash, undefined, !d.delivered);
    if (a.kind === "pay") say(d.delivered ? `${name(a.worker)} was paid $${dollars(a.amount)}.` : `${name(a.worker)}'s $${dollars(a.amount)} was set aside, because the wallet still couldn't receive it.`, d.hash, undefined, !d.delivered);
    if (a.kind === "release") say(`${name(a.worker)} collected the $${dollars(a.amount)} that was set aside.`, d.hash);
  }, [launch, land, name, say]);

  const loop = useCallback(async () => {
    const mine = ++token.current, alive = () => mine === token.current;
    resting.current = false;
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
        say("Opened pretend accounts for Ada, Ben and Chi. Chi's wallet starts out unable to receive dollars.", o.hash);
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
        seen.current = out.vault.workers.map((w) => houseOf(w, out.wallets[w.address]));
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
          // Stellar's public records can lag a few seconds behind an approval, so keep looking for it.
          if (paid && approved.current && ++idle < 20) { setNow("Chi said yes. Delivering the pay that was set aside."); await new Promise((f) => setTimeout(f, 2000)); continue; }
          if (paid) { resting.current = true; setPhase("waiting"); setNow("Chi's pay is safe in the vault, waiting for the wallet to be ready."); return; }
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
    approved.current = false;
    list.current = [];
    try { sessionStorage.removeItem(STORE); } catch { /* private window */ }
    seen.current = ["dark", "dark", "dark"];
    clear();
    setVault(null);
    setEntries([]);
    void loop();
  };
  const approve = async () => {
    setApproving(true);
    setError("");
    try {
      const { hash } = await api<{ hash: string }>("/api/demo", { step: "approve", session: run.current!.session });
      approved.current = true;
      launch({ kind: "note", to: 2 });
      say("Chi opened the link and approved dollars. The wallet can receive them now.", hash);
      setWallets((w) => ({ ...w, [list.current[2]]: "ready" }));
      if (resting.current) void loop();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setApproving(false);
    }
  };

  const workers = vault?.workers ?? PREVIEW;
  const paid = vault ? vault.workers.filter((w) => w.nextDue >= 1).length : 0;
  const tested = vault ? vault.workers.filter((w) => w.rehearsed > 0).length : 0;
  const day = phase === "idle" ? 0.06 : phase === "done" ? 1 : Math.min(0.92, 0.14 + tested * 0.1 + paid * 0.12);
  const chi = vault?.workers[2];
  const began = phase !== "idle";
  const beforePayday = vault && paid === 0 && vault.paydaysPassed === 0;

  const houses = NAMES.map((_, i): House => air.find((l) => l.to === i && l.before && progress(l, moment) < (l.bounce ? 0.5 : 0.97))?.before ?? houseOf(vault?.workers[i], wallets[workers[i].address]));
  const flights: Flight[] = air.map((l) => ({ key: l.key, kind: l.kind, to: l.to, bounce: l.bounce, p: progress(l, moment) }));
  const held = `$${cents(vault ? vault.available + vault.owed : 0n)}`;

  return (
    <div className="live">
      <div className="live-head">
        <div>
          <h1>Live payday</h1>
          <p className="lead">Watch the agent run a whole payday for three pretend workers, on two real blockchains.</p>
        </div>
        <div className="live-do">
          {phase === "idle" && <><button className="go" onClick={start}>Run a live payday</button><p className="hint">About two minutes. No wallet needed.</p></>}
          {phase === "done" && <button className="go" onClick={start}>Run it again</button>}
          {phase === "stuck" && <div className="row"><button className="go" onClick={() => void loop()}>Continue</button><button className="plain" onClick={start}>Start over</button></div>}
        </div>
      </div>
      <div className="theatre">
        <Town day={day} houses={houses} flights={flights} sign={held} names={NAMES} label={`The vault holds ${held}. ${workers.map((w, i) => `${NAMES[i]}: ${look(w, wallets[w.address], began && vault !== null).text}`).join(". ")}.`} />
        <div className="caption">
          <p role="status">{phase === "running" || phase === "waiting" ? <><span className={phase === "running" ? "pulse" : "pulse still"} aria-hidden="true" />{now}</> : phase === "done" ? "Everyone was paid. Open any step below to see it on the blockchain." : phase === "stuck" ? "Stopped. Your payday is saved, so you can continue." : "It's the middle of the night. Nobody has been checked yet."}</p>
          {vault && chi && chi.rehearsed > 0 && !chi.ready && wallets[chi.address] !== "ready" && phase !== "stuck" && <button className="small" onClick={() => void approve()} disabled={approving}>{approving ? "Approving…" : "Approve as Chi"}</button>}
          {vault && <p className="until"><span>{beforePayday ? "Payday in" : "Payday"}</span> <b>{beforePayday ? <Clock until={vault.nextPayday} now={vault.now} at={readAt} /> : "Today"}</b></p>}
        </div>
      </div>
      {error && <p className="oops" role="alert">{error}</p>}
      <div className="live-below">
        <ul className="slips" aria-label="Workers">
          {workers.map((w, i) => (
            <Payslip key={w.address} name={NAMES[i]} worker={w} wallet={wallets[w.address]} began={began && vault !== null} />
          ))}
        </ul>
        <section className="log" aria-label="What has happened">
          <h2>What has happened</h2>
          {entries.length === 0 ? <p className="hint">Each step will be listed here with a link to it on the blockchain.</p>
            : <ol>{entries.map((e) => <li key={e.id} className={e.bad ? "bad" : ""}>{e.text}{e.href && <> <a href={e.href} target="_blank" rel="noreferrer">See it</a></>}</li>)}</ol>}
          {phase === "done" && <p>Next, <Link href="/app/trick">try to steal from the agent</Link> or <Link href="/app/payroll">set up your own payroll</Link>.</p>}
        </section>
      </div>
    </div>
  );
}
