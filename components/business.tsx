"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Address, Keypair, Operation, StrKey } from "@stellar/stellar-sdk";
import deployment from "@/deployment.json";
import { api, remember, short } from "@/lib/client.ts";
import { USDC_CONTRACT, arg, contractAddress, dollars, parseDollars, sendOp } from "@/lib/chain.ts";
import { FREE_PAYDAYS } from "@/lib/plan.ts";
import { type Draft, fitTestMoney } from "@/lib/helper.ts";
import { Dashboard } from "./dashboard.tsx";
import { testWallet, useWallet } from "./wallet.tsx";

type Row = { id: number; name: string; address: string; pay: string };
const EVERY = [["Every day", 1], ["Every week", 7], ["Every two weeks", 14], ["Every 30 days", 30]] as const;
/** The shared test money covers this much per payday, including the test payments. */
export const TEST_LIMIT = 4_500_000n;

/** A date-and-time field's text for a moment, in the visitor's own time zone. */
const field = (t: number) => new Date(t - new Date(t).getTimezoneOffset() * 60_000).toISOString().slice(0, 16);

export function problem(row: Row, rows: Row[]): string | null {
  const address = row.address.trim();
  if (!row.name.trim()) return "Add a name.";
  if (!address) return "Add their wallet address, or use a pretend one.";
  if (!StrKey.isValidEd25519PublicKey(address)) return "That isn't a Stellar wallet address. It starts with G and has 56 characters.";
  if (rows.some((r) => r.id !== row.id && r.address.trim() === address)) return "Two people have this same wallet.";
  if (parseDollars(row.pay) === null) return "Enter their pay as dollars, like 0.05.";
  return null;
}

export function Business() {
  const vault = useSearchParams().get("vault");
  if (vault) return StrKey.isValidContract(vault) ? <Dashboard key={vault} id={vault} /> : <><h1>That isn&rsquo;t a vault link.</h1><p><Link className="go" href="/app/payroll">Set up payroll</Link></p></>;
  return <Setup />;
}

function Setup() {
  const router = useRouter();
  const invited = useSearchParams().get("worker") ?? "";
  const { wallet, own, make } = useWallet("business");
  const [rows, setRows] = useState<Row[]>([StrKey.isValidEd25519PublicKey(invited) ? { id: 1, name: "Me", address: invited, pay: "0.05" } : { id: 1, name: "", address: "", pay: "0.05" }]);
  const [when, setWhen] = useState(() => field(Date.now() + 10 * 60_000));
  const [every, setEvery] = useState(30);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [mine, setMine] = useState<string[]>([]);
  useEffect(() => setMine(remember<string[]>("vaults") ?? []), []);
  const forget = (id: string) => setMine(remember("vaults", mine.filter((v) => v !== id)) ?? []);
  const edit = (id: number, change: Partial<Row>) => { setError(""); setRows((all) => all.map((r) => (r.id === id ? { ...r, ...change } : r))); };
  const total = rows.reduce((s, r) => s + (parseDollars(r.pay) ?? 0n), 0n);
  const [said, setSaid] = useState("");
  const [drafting, setDrafting] = useState(false);
  const [heard, setHeard] = useState<string[] | null>(null);
  const [helpError, setHelpError] = useState("");
  const missing = rows.filter((r) => !r.address.trim()).length;

  /** Ask the AI to fill in the form from a sentence. It only fills fields: the owner still checks and signs. */
  const draft = async () => {
    setDrafting(true);
    setHelpError("");
    setHeard(null);
    try {
      const d = new Date(), now = `${field(d.getTime())}, ${d.toLocaleDateString("en-GB", { weekday: "long" })}`;
      const { draft: got } = await api<{ draft: Draft }>("/api/assist", { kind: "draft", text: said, now });
      if (!got.workers.length && !got.first && !got.every) throw new Error("The AI couldn't find a payroll in that. Try something like: pay Ada $40 every Friday.");
      const told: string[] = [];
      if (got.workers.length) {
        const fit = fitTestMoney(got.workers, TEST_LIMIT);
        setRows(fit.workers.map((w, i) => ({ id: i + 1, name: w.name, address: w.address, pay: w.pay || "0.05" })));
        told.push(`${got.workers.length === 1 ? "1 person" : `${got.workers.length} people`}: ${fit.workers.map((w) => `${w.name} $${w.pay || "0.05"}`).join(", ")}.`);
        if (fit.by > 1) told.push(`This is test money, so every amount was divided by ${fit.by.toLocaleString("en")}: ${got.workers[0].name}'s $${got.workers[0].pay} became $${fit.workers[0].pay}.`);
        if (got.workers.some((w) => !w.pay)) told.push("Someone's pay wasn't given, so it's set to $0.05. Change it below.");
      }
      if (got.every) { setEvery(got.every); told.push(`Paid ${EVERY.find(([, n]) => n === got.every)![0].toLowerCase()}.`); }
      if (got.first && new Date(got.first).getTime() > Date.now() + 60_000) { setWhen(got.first); told.push(`First payday ${new Date(got.first).toLocaleString("en-GB", { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" })}.`); }
      setTried(false);
      setError("");
      setHeard([...told, ...got.notes]);
    } catch (e) { setHelpError((e as Error).message); }
    setDrafting(false);
  };

  const create = async () => {
    setTried(true);
    setError("");
    if (rows.some((r) => problem(r, rows))) return setError("Some workers need fixing. The notes under each one say how.");
    const first = Math.floor(new Date(when).getTime() / 1000);
    if (!Number.isFinite(first) || first * 1000 < Date.now() + 60_000) return setError("Choose a first payday at least a minute from now.");
    if (total > TEST_LIMIT) return setError(`This is test money. Keep each payday to $${dollars(TEST_LIMIT)} in total.`);
    try {
      const owner = wallet ?? testWallet("business") ?? make();
      setBusy(own ? `Getting ${own.name} ready.` : "Opening your business wallet.");
      // Fees are paid in test XLM. A new wallet, or one with almost none, gets some for free.
      await api("/api/gas", { wallet: owner.publicKey() });
      const { agent } = await api<{ agent: string }>("/api/watch");
      setBusy(own ? `Creating the vault. ${own.name} will ask you to sign.` : "Creating the vault on Stellar.");
      const salt = crypto.getRandomValues(new Uint8Array(32));
      await sendOp(owner, Operation.createCustomContract({
        address: new Address(owner.publicKey()), wasmHash: Buffer.from(deployment.wasmSha256, "hex"), salt: Buffer.from(salt),
        constructorArgs: [arg.address(owner.publicKey()), arg.address(agent), arg.address(USDC_CONTRACT), arg.time(first), arg.time(every * 86_400),
          arg.workers(rows.map((r) => ({ address: r.address.trim(), pay: parseDollars(r.pay)! })))],
      }));
      const id = contractAddress(owner.publicKey(), salt);
      remember(`names:${id}`, Object.fromEntries(rows.map((r) => [r.address.trim(), r.name.trim()])));
      remember("vaults", [id, ...mine].slice(0, 20));
      setBusy("Asking the agent to look after it.");
      await api("/api/watch", { vault: id });
      router.push(`/app/payroll?vault=${id}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy("");
    }
  };

  return (
    <>
      {useSearchParams().get("closed") && <p className="good" role="status">The payroll is closed, and its spare money is back in your business wallet.</p>}
      <h1>Set up a payroll</h1>
      <p className="lead">Say who works for you, what they earn and when payday is. That list is locked into a contract only you can change, and the agent takes it from there. Test money only.</p>
      {mine.length > 0 && (
        <section className="panel mine">
          <h2>Your payrolls</h2>
          <ul>{mine.map((v) => (
            <li key={v}><Link href={`/app/payroll?vault=${v}`} className="address">{short(v)}</Link>
              <span className="row"><Link className="small plain" href={`/app/payroll?vault=${v}`}>Open</Link><button type="button" className="small plain" onClick={() => { if (confirm("Take this payroll off your list? It stays on the blockchain. To stop it and take back its spare money, open it and press Close payroll.")) forget(v); }} aria-label={`Remove ${short(v)} from the list`}>Remove</button></span></li>
          ))}</ul>
        </section>
      )}
      <form className="setup" onSubmit={(e) => { e.preventDefault(); void create(); }} noValidate>
        <fieldset disabled={Boolean(busy)}>
          <section className="panel helper">
          <h2>Say it in your own words</h2>
          <p>Describe your payroll and the AI fills in the form below. It can&rsquo;t create or pay anything: you check every field, then sign.</p>
          <label className="said">Your payroll<textarea rows={3} maxLength={800} value={said} onChange={(e) => setSaid(e.target.value)} placeholder="Pay Ada $40 and Ben $35 every Friday, starting this week. Chi gets $50." /></label>
          <div className="row"><button type="button" className="plain" disabled={drafting || !said.trim()} onClick={() => void draft()}>{drafting ? "Reading it…" : "Fill in the form"}</button>
            {!said && <button type="button" className="small plain" onClick={() => setSaid("Pay Ada $40 and Ben $35 every Friday, starting this week. Chi gets $50.")}>Use the example</button>}</div>
          {drafting && <p className="now" role="status"><span className="pulse" aria-hidden="true" />The AI is reading your payroll.</p>}
          {helpError && <p className="oops" role="alert">{helpError}</p>}
          {heard && <div className="heard" role="status"><p><b>Filled in by the AI. Check it below before you create it.</b></p><ul>{heard.map((h, i) => <li key={i}>{h}</li>)}</ul>
            {missing > 0 && <><p>{missing === rows.length ? "Nobody has a wallet address yet." : `${missing} still need a wallet address.`} Ask them for theirs, or try it with pretend ones.</p>
              <button type="button" className="small plain" onClick={() => setRows((all) => all.map((r) => (r.address.trim() ? r : { ...r, address: Keypair.random().publicKey() })))}>Give {missing === 1 ? "them a pretend wallet" : `all ${missing} pretend wallets`}</button></>}</div>}
          </section>
          <section className="panel">
          <h2>When is payday?</h2>
          <div className="when">
            <label>First payday<input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} /></label>
            <div className="pick" role="radiogroup" aria-label="How often"><span>Then</span><div>{EVERY.map(([t, d]) => <label key={d}><input type="radio" name="every" checked={every === d} onChange={() => setEvery(d)} /><span>{t}</span></label>)}</div></div>
          </div>
          <p className="hint" suppressHydrationWarning>The agent visits every payroll once a day, at {new Date(Date.UTC(2026, 0, 1, 8)).toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit" })} your time. You can also run it yourself at any moment. Free test money covers the first {FREE_PAYDAYS} paydays.</p>
          </section>
          <section className="panel">
          <h2>Who gets paid?</h2>
          <ul className="rows">
            {rows.map((r, i) => {
              const wrong = tried ? problem(r, rows) : null;
              return (
                <li key={r.id}>
                  <label>Name<input value={r.name} maxLength={40} onChange={(e) => edit(r.id, { name: e.target.value })} autoComplete="off" /></label>
                  <label className="grow">Wallet address<input value={r.address} onChange={(e) => edit(r.id, { address: e.target.value })} spellCheck={false} autoComplete="off" placeholder="G…" /></label>
                  <label className="pay">Pay in dollars<input value={r.pay} inputMode="decimal" onChange={(e) => edit(r.id, { pay: e.target.value })} autoComplete="off" /></label>
                  <div className="row">
                    {!r.address && <button type="button" className="small plain" onClick={() => edit(r.id, { address: Keypair.random().publicKey(), name: r.name || ["Ada", "Ben", "Chi", "Dee", "Eli"][i % 5] })}>Use a pretend worker</button>}
                    {rows.length > 1 && <button type="button" className="small plain" onClick={() => setRows((all) => all.filter((x) => x.id !== r.id))} aria-label={`Remove ${r.name || `worker ${i + 1}`}`}>Remove</button>}
                  </div>
                  {wrong && <p className="oops">{wrong}</p>}
                </li>
              );
            })}
          </ul>
          <button type="button" className="small plain" disabled={rows.length >= 20} onClick={() => setRows((all) => [...all, { id: Math.max(...all.map((r) => r.id)) + 1, name: "", address: "", pay: "0.05" }])}>Add a worker</button>
          <p className="hint">No address yet? Send them to <Link href="/app/wallet">My wallet</Link>. It makes a test wallet and gives them an address to send you.</p>
          </section>
          <p className="total">Each payday costs <b>${dollars(total)}</b></p>
          {error && <p className="oops" role="alert">{error}</p>}
          <button className="go">{busy ? "Setting it up…" : "Create payroll"}</button>
        </fieldset>
        {busy && <p className="now" role="status"><span className="pulse" aria-hidden="true" />{busy}</p>}
      </form>
    </>
  );
}
