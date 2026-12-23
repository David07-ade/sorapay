"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import { api, remember, short } from "@/lib/client.ts";
import { PASSPHRASE, USDC, arg, call, cents, contractUrl, dollars, parseDollars, signWith, soroban, submit, txUrl, view, walletStatus, type Signer, type VaultState } from "@/lib/chain.ts";
import type { Action, Wallets } from "@/lib/plan.ts";
import type { Done } from "@/lib/server.ts";
import { Clock } from "./clock.tsx";
import { Mark, look } from "./payslip.tsx";
import { Copy, testWallet, useWallet } from "./wallet.tsx";
import { day } from "./worker.tsx";

type Loaded = { vault: VaultState; wallets: Wallets; actions: Action[] };

export function Dashboard({ id }: { id: string }) {
  const [data, setData] = useState<Loaded | null>(null);
  const [at, setAt] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [log, setLog] = useState<Array<{ text: string; href?: string; bad?: boolean }>>([]);
  const [link, setLink] = useState("");
  const [names, setNames] = useState<Record<string, string>>({});
  const { wallet: owner, own } = useWallet("business");
  const alive = useRef(true);
  const load = useCallback(() => api<Loaded>(`/api/vault/${id}`).then((d) => { if (alive.current) { setData(d); setAt(Date.now()); } return d; }), [id]);
  useEffect(() => {
    alive.current = true;
    setNames(remember<Record<string, string>>(`names:${id}`) ?? {});
    setLink(window.location.origin);
    load().catch((e: Error) => setError(e.message));
    return () => { alive.current = false; };
  }, [id, load]);

  const name = (address: string) => names[address] ?? short(address);
  const say = (text: string, hash?: string, bad?: boolean) => setLog((l) => [...l, { text, href: hash ? (hash.startsWith("0x") ? `https://explorer.testnet.arc.io/tx/${hash}` : txUrl(hash)) : undefined, bad }]);
  const work = async (what: string, job: () => Promise<void>) => {
    setBusy(what);
    setError("");
    try { await job(); await load(); } catch (e) { setError((e as Error).message); await load().catch(() => {}); } finally { setBusy(""); }
  };
  const told = (d: Done) => {
    const a = d.action, who = "worker" in a ? name(a.worker) : "";
    if (d.error) return say(`${d.error}`, d.hash, true);
    if (d.pending) return say("Money left Arc.", d.pending);
    if (a.kind === "bring" && (d.hash || d.landed)) say("Money landed in the vault.", d.hash);
    if (a.kind === "rehearse") say(d.delivered ? `${who} received a test cent.` : `${who}'s test cent bounced. The wallet couldn't receive dollars yet.`, d.hash, !d.delivered);
    if (a.kind === "pay") say(d.delivered ? `${who} was paid $${dollars(a.amount)}.` : `${who}'s $${dollars(a.amount)} was set aside.`, d.hash, !d.delivered);
    if (a.kind === "release") say(`${who} collected $${dollars(a.amount)}.`, d.hash);
  };
  const runAgent = () => work("The agent is working.", async () => {
    let burn: string | undefined;
    for (let i = 0; i < 40 && alive.current; i++) {
      const { done } = await api<{ done: Done }>("/api/step", { vault: id, burn });
      if (!(done.pending && done.pending === burn)) told(done);
      burn = done.pending;
      if (done.error || ["wait", "ask", "paused"].includes(done.action.kind)) break;
      await load();
    }
  });

  if (!data) return error ? <><h1>We couldn&rsquo;t open this vault.</h1><p className="oops" role="alert">{error}</p><button className="go" onClick={() => { setError(""); load().catch((e: Error) => setError(e.message)); }}>Try again</button></>
    : <p className="now" role="status"><span className="pulse" aria-hidden="true" />Reading the vault from Stellar.</p>;
  const { vault: v, wallets, actions } = data;
  const isOwner = owner?.publicKey() === v.owner;
  // Made with this browser's test wallet while a connected wallet is in use: say how to get back to it.
  const byTest = !isOwner && own && testWallet("business")?.publicKey() === v.owner;
  const todo = actions.find((a) => !["ask", "wait", "paused"].includes(a.kind)), waiting = actions.find((a) => a.kind === "wait"), asks = actions.filter((a) => a.kind === "ask");
  const ready = v.workers.filter((w) => w.ready).length;
  const stuck = v.workers.filter((w) => wallets[w.address] !== "ready");

  return (
    <>
      <div className="title"><h1>Payday {v.paused ? "is paused" : <>in <Clock until={v.nextPayday} now={v.now} at={at} /></>}</h1><p>{day(v.nextPayday)}</p></div>
      <dl className="facts">
        <div><dt>Free money in the vault</dt><dd>${cents(v.available)}</dd></div>
        <div><dt>Owed to workers now</dt><dd>${dollars(v.owed)}</dd></div>
        <div><dt>Next payday costs</dt><dd>${dollars(v.workers.reduce((s, w) => s + w.pay, 0n))}</dd></div>
        <div><dt>Wallets ready</dt><dd>{ready} of {v.workers.length}</dd></div>
      </dl>
      <section className="agent panel">
        <div>
          <h2>The agent</h2>
          <p>{v.paused ? "Paused. It won't do anything until you turn it back on." : todo ? `Next: ${todo.why}` : asks.length ? `Waiting for ${asks.map((a) => name("worker" in a ? a.worker : "")).join(", ")} to approve dollars. Send them their link below.` : waiting?.why ?? "Nothing to do."}</p>
          <p className="hint">It checks this vault once a day by itself. You can also run it now.</p>
        </div>
        <button className="go" onClick={() => void runAgent()} disabled={Boolean(busy) || v.paused && !todo}>{busy === "The agent is working." ? "Working…" : "Run the agent now"}</button>
      </section>
      {stuck.length > 0 && <Explain key={stuck.map((w) => w.address).join()} {...{ id, stuck: stuck.map((w) => w.address), names, link, payday: day(v.nextPayday), name }} />}
      {busy && <p className="now" role="status"><span className="pulse" aria-hidden="true" />{busy}</p>}
      {error && <p className="oops" role="alert">{error}</p>}
      {log.length > 0 && <section className="log panel"><h2>What has happened</h2><ol>{log.map((l, i) => <li key={i} className={l.bad ? "bad" : ""}>{l.text}{l.href && <> <a href={l.href} target="_blank" rel="noreferrer">See it</a></>}</li>)}</ol></section>}
      <section className="panel">
      <h2>Workers</h2>
      {v.workers.length === 0 && <p>Nobody is on the payroll yet.</p>}
      <ul className="people">
        {v.workers.map((w) => {
          const l = look(w, wallets[w.address], true), notReady = wallets[w.address] !== "ready";
          return (
            <li key={w.address}>
              <p className="who">{name(w.address)}<span>{short(w.address)}</span></p>
              <p className="amount">${dollars(w.pay)}</p>
              <p className={`status ${notReady ? "warn" : l.tone}`}><Mark tone={notReady ? "warn" : l.tone} />{notReady && w.waiting === 0n ? "Hasn't approved dollars" : l.text}</p>
              <div className="row">
                {notReady && <Copy text={`${link}/w/${id}/${w.address}`} label="Copy their link" />}
                {isOwner && <button className="small plain" disabled={Boolean(busy)} onClick={() => { if (confirm(`Take ${name(w.address)} off the payroll?`)) void work(`Removing ${name(w.address)}.`, async () => say(`${name(w.address)} was removed.`, (await call(owner!, id, "remove_worker", [arg.address(w.address)])).hash)); }}>Remove</button>}
              </div>
            </li>
          );
        })}
      </ul>
      </section>
      {isOwner ? <Owner {...{ v, owner: owner!, busy, work, say, names, setNames }} /> : byTest
        ? <p className="hint">You made this payroll with your test wallet, and {own.name} is connected now. To change it, <Link href="/app/wallet">disconnect {own.name}</Link> to go back to your test wallet.</p>
        : <p className="hint">Only the business that created this vault can change it. You&rsquo;re looking at it as a visitor.</p>}
      <p className="hint"><a href={contractUrl(id)} target="_blank" rel="noreferrer">See this vault on the blockchain</a> or <Link href="/app/payroll">set up another</Link>.</p>
    </>
  );
}

function Owner({ v, owner, busy, work, say, names, setNames }: {
  v: VaultState; owner: Signer; busy: string; work: (what: string, job: () => Promise<void>) => Promise<void>;
  say: (text: string, hash?: string) => void; names: Record<string, string>; setNames: (n: Record<string, string>) => void;
}) {
  const router = useRouter();
  const [who, setWho] = useState({ name: "", address: "", pay: "0.05" });
  /**
   * A contract can't be erased from the blockchain, so closing means: stop the agent, take back the money
   * nobody is owed, and drop the vault from this browser's list. Pay already owed stays for the workers.
   */
  const close = () => work("Closing the payroll.", async () => {
    if (!v.paused) say("The agent is stopped.", (await call(owner, v.id, "set_paused", [arg.flag(true)])).hash);
    const spare = await view<bigint>(v.id, "available");
    if (spare > 0n) {
      // The business wallet must say yes to dollars before it can take them back.
      if ((await walletStatus(owner.publicKey())) !== "ready") {
        const tx = await signWith(owner, new TransactionBuilder(await soroban.getAccount(owner.publicKey()), { fee: "10000", networkPassphrase: PASSPHRASE }).addOperation(Operation.changeTrust({ asset: USDC })).setTimeout(90).build());
        if ((await submit(tx)) === "clash") throw new Error("Stellar is busy. Press Close payroll again.");
      }
      say(`$${dollars(spare)} came back to the business wallet.`, (await call(owner, v.id, "withdraw", [arg.amount(spare)])).hash);
    }
    remember("vaults", (remember<string[]>("vaults") ?? []).filter((id) => id !== v.id));
    if (v.owed > 0n) say(`$${dollars(v.owed)} stays in the vault, because workers are owed it. They can still collect it.`);
    else router.push("/app/payroll?closed=1");
  });
  const add = () => work("Updating the payroll.", async () => {
    const address = who.address.trim(), pay = parseDollars(who.pay);
    if (!who.name.trim()) throw new Error("Add their name.");
    if (!/^G[A-Z2-7]{55}$/.test(address)) throw new Error("That isn't a Stellar wallet address. It starts with G and has 56 characters.");
    if (!pay) throw new Error("Enter their pay as dollars, like 0.05.");
    const { hash } = await call(owner, v.id, "set_worker", [arg.address(address), arg.amount(pay)]);
    const next = { ...names, [address]: who.name.trim() };
    remember(`names:${v.id}`, next);
    setNames(next);
    say(`${who.name.trim()} is on the payroll at $${dollars(pay)}.`, hash);
    setWho({ name: "", address: "", pay: "0.05" });
  });
  return (
    <section className="owner panel">
      <h2>Change the payroll</h2>
      <form className="rows" onSubmit={(e) => { e.preventDefault(); void add(); }}>
        <label>Name<input value={who.name} maxLength={40} onChange={(e) => setWho({ ...who, name: e.target.value })} autoComplete="off" /></label>
        <label className="grow">Wallet address<input value={who.address} onChange={(e) => setWho({ ...who, address: e.target.value })} spellCheck={false} autoComplete="off" placeholder="G…" /></label>
        <label className="pay">Pay in dollars<input value={who.pay} inputMode="decimal" onChange={(e) => setWho({ ...who, pay: e.target.value })} autoComplete="off" /></label>
        <button className="button" disabled={Boolean(busy)}>Add or update</button>
      </form>
      <div className="row">
        <button className="small plain" disabled={Boolean(busy)} onClick={() => void work(v.paused ? "Turning the agent back on." : "Pausing the agent.", async () => say(v.paused ? "The agent is back on." : "The agent is paused.", (await call(owner, v.id, "set_paused", [arg.flag(!v.paused)])).hash))}>{v.paused ? "Turn the agent back on" : "Pause the agent"}</button>
        <button className="small plain danger" disabled={Boolean(busy)} onClick={() => { if (confirm("Close this payroll? The agent stops, spare money comes back to you, and it leaves your list. Pay workers are already owed stays for them.")) void close(); }}>Close payroll</button>
      </div>
    </section>
  );
}

type Explained = { summary: string; byAi: boolean; messages: Record<string, string> };
/**
 * Someone can't be paid yet: the AI says why in plain words and writes each of them a message with their
 * link, ready to paste into WhatsApp or email. It only writes words; the owner decides what to send.
 */
function Explain({ id, stuck, names, link, payday, name }: { id: string; stuck: string[]; names: Record<string, string>; link: string; payday: string; name: (a: string) => string }) {
  const [got, setGot] = useState<Explained | null>(null);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState("");
  const ask = async () => {
    setAsking(true);
    setError("");
    try { setGot((await api<{ explained: Explained | null }>("/api/assist", { kind: "explain", vault: id, names, payday })).explained); }
    catch (e) { setError((e as Error).message); }
    setAsking(false);
  };
  const who = stuck.map(name);
  return (
    <section className="panel explain">
      <h2>{who.length === 1 ? `${who[0]} can't be paid yet` : `${who.length} people can't be paid yet`}</h2>
      {!got && <><p>Their wallet hasn&rsquo;t said yes to dollars. Ask the AI what that means and what to send them.</p>
        <button type="button" className="plain" disabled={asking} onClick={() => void ask()}>{asking ? "Thinking…" : "Explain it to me"}</button></>}
      {asking && <p className="now" role="status"><span className="pulse" aria-hidden="true" />The AI is looking at this payroll.</p>}
      {error && <p className="oops" role="alert">{error}</p>}
      {got && <>
        <p className="said-by">{got.byAi ? "Written by the AI from this payroll's real state." : "The AI is busy, so here is the standard explanation."}</p>
        <p className="summary">{got.summary}</p>
        <ul className="messages">{stuck.map((a) => {
          const text = (got.messages[a] ?? "").replaceAll("{link}", `${link}/w/${id}/${a}`);
          return text && <li key={a}><h3>Message for {name(a)}</h3><p>{text}</p><Copy text={text} label="Copy message" /></li>;
        })}</ul>
      </>}
    </section>
  );
}
