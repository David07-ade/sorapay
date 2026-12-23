"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { dollars, parseDollars, txUrl, walletStatus } from "@/lib/chain.ts";
import { USDC_ISSUER } from "@/lib/cctp.ts";
import { short } from "@/lib/client.ts";
import { Icon } from "./icons.tsx";
import { Copy, approveDollars, connectOwn, disconnectOwn, useWallet } from "./wallet.tsx";

type Got = { hash: string; when: string; amount: bigint; from: string };
type Money = { ready: boolean; balance: bigint; got: Got[] };
const HORIZON = "https://horizon-testnet.stellar.org";
const isDollar = (x: { asset_code?: string; asset_issuer?: string }) => x.asset_code === "USDC" && x.asset_issuer === USDC_ISSUER;

/** What this wallet holds and has received, read from Stellar by the browser. */
async function readMoney(address: string): Promise<Money> {
  if ((await walletStatus(address)) !== "ready") return { ready: false, balance: 0n, got: [] };
  const [account, payments] = await Promise.all([`accounts/${address}`, `accounts/${address}/payments?order=desc&limit=20`].map((path) => fetch(`${HORIZON}/${path}`, { cache: "no-store" }).then((r) => { if (!r.ok) throw new Error("Stellar didn't answer. Try again in a moment."); return r.json(); })));
  type Change = { asset_code?: string; asset_issuer?: string; amount: string; to?: string; from?: string };
  type Payment = Change & { type: string; transaction_hash: string; created_at: string; asset_balance_changes?: Change[] };
  const got = (payments._embedded.records as Payment[]).flatMap((p) => (p.type === "invoke_host_function" ? p.asset_balance_changes ?? [] : [p]).filter((c) => isDollar(c) && c.to === address)
    .map((c) => ({ hash: p.transaction_hash, when: p.created_at, amount: parseDollars(c.amount) ?? 0n, from: c.from ?? "" })));
  const line = account.balances.find(isDollar) as { balance: string } | undefined;
  return { ready: true, balance: parseDollars(line?.balance ?? "0") ?? 0n, got };
}

export function MyWallet() {
  const { wallet, own, make } = useWallet("worker");
  const { wallet: business } = useWallet("business");
  const [money, setMoney] = useState<Money | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [checked, setChecked] = useState<"" | "busy" | number>("");
  const address = wallet?.publicKey();
  const load = useCallback(async () => {
    if (!address) return;
    try { setMoney(await readMoney(address)); setChecked(Date.now()); } catch (e) { setError((e as Error).message); }
  }, [address]);
  useEffect(() => { setMoney(null); setChecked(""); void load(); }, [load]);
  const [linking, setLinking] = useState(false);
  const connect = async () => {
    setError("");
    setLinking(true);
    try { await connectOwn(); } catch (e) { const m = (e as Error).message; if (!/said no/.test(m)) setError(m); }
    setLinking(false);
  };
  const disconnect = async () => { setError(""); await disconnectOwn(); };

  const create = async () => {
    setBusy(true);
    setError("");
    try {
      const w = wallet ?? make();
      await approveDollars(w);
      // The approval is final before Stellar's public records show it, so look until they do.
      for (let i = 0; i < 12; i++) {
        const now = await readMoney(w.publicKey());
        setMoney(now);
        if (now.ready) break;
        await new Promise((r) => setTimeout(r, 1200));
      }
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };

  return (
    <>
      <h1>{own ? "My wallet" : wallet ? "My test wallet" : "Get a wallet"}</h1>
      <p className="lead">{own ? `Connected through ${own.name}. SoraPay never sees its keys: ${own.name} signs everything itself. SoraPay runs on Stellar's test network, so only test money moves.`
        : wallet ? "It lives in this browser and holds pretend money only."
        : "Be the worker for a minute: get a wallet, put it on a payroll, and watch the pay arrive. Make a test wallet in one tap, or connect a Stellar wallet you already use."}</p>
      {error && <p className="oops" role="alert">{error}</p>}
      {wallet === null && (
        <div className="empty">
          <div className="pass blank" aria-hidden="true"><span>Test wallet</span><b>$0.00</b><span>No address yet</span></div>
          <div className="row"><button className="go" onClick={() => void create()} disabled={busy || linking}>{busy ? "Making it…" : "Create my test wallet"}</button>
            <button className="plain" onClick={() => void connect()} disabled={busy || linking}>{linking ? "Opening…" : "Connect my own wallet"}</button></div>
          <p className="hint">A test wallet is free, with no sign-up, and lives in this browser. Or connect Varial (formerly Freighter), xBull, Lobstr or Albedo, set to Testnet. Albedo works on phones with nothing to install. SoraPay pays the small deposit either way.</p>
        </div>
      )}
      {wallet && (
        <div className="purse">
          <div>
            <div className="pass"><span>{own ? `${own.name} wallet` : "Test wallet"}</span><b>{money ? `$${dollars(money.balance)}` : "…"}</b><span className="address">{address}</span></div>
            {typeof checked === "number" && <p className="hint" role="status" key={checked}>Checked on Stellar at {new Date(checked).toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit", second: "2-digit" })}.</p>}
            <div className="row"><Copy text={address!} label="Copy address" /><button type="button" className="small plain" disabled={checked === "busy"} onClick={async () => { setError(""); setChecked("busy"); await Promise.all([load(), new Promise((r) => setTimeout(r, 600))]); setChecked((c) => (c === "busy" ? "" : c)); }}>{checked === "busy" ? "Checking…" : "Refresh"}</button><a href={`https://stellar.expert/explorer/testnet/account/${address}`} target="_blank" rel="noreferrer">See it on Stellar</a>
              {!own && <button type="button" className="small plain" disabled={linking} onClick={() => void connect()}>{linking ? "Opening…" : "Use my own wallet"}</button>}</div>
            {own && <div className="linked"><p><span className="dot" aria-hidden="true" /><b>Connected with {own.name}</b><span>Disconnecting only forgets it here. Your wallet and its money stay yours, and you can connect it again any time.</span></p>
              <button type="button" className="plain" onClick={() => void disconnect()}>Disconnect</button></div>}
          </div>
          <ol className="steps">
            <li className="done"><Icon name="check" /><div><h2>{own ? "Wallet connected" : "Wallet made"}</h2><p>Its address is <span className="address">{short(address!)}</span>.</p></div></li>
            <li className={money?.ready ? "done" : "now-step"}><Icon name={money?.ready ? "check" : "coin"} /><div><h2>{money?.ready ? "Can receive dollars" : "Let it receive dollars"}</h2>
              {money && !money.ready && <><p>Wallets on Stellar refuse dollars until their owner says yes.{own && ` ${own.name} will ask you to sign.`}</p><button className="go" onClick={() => void create()} disabled={busy}>{busy ? "Setting it up…" : "Say yes to dollars"}</button></>}
              {!money && !error && <p>Checking on Stellar.</p>}</div></li>
            <li className={money?.got.length ? "done" : money?.ready ? "now-step" : ""}><Icon name={money?.got.length ? "check" : "payroll"} /><div><h2>{money?.got.length ? "Paid" : "Get paid"}</h2><p>{money?.got.length ? "Your payments are listed below." : "Put this wallet on a payroll, then run the agent."}</p>
              {money?.ready && <Link className={money.got.length ? "plain" : "go"} href={`/app/payroll?worker=${address}`}>Put me on a payroll</Link>}</div></li>
          </ol>
        </div>
      )}
      {money && money.got.length > 0 && (
        <section className="panel"><h2>Money received</h2>
          <ul className="got">{money.got.map((g, i) => <li key={g.hash + i}><b>${dollars(g.amount)}</b><span>{g.amount === 100_000n ? "Test cent before payday" : "Pay"}</span><time dateTime={g.when}>{new Date(g.when).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</time><a href={txUrl(g.hash)} target="_blank" rel="noreferrer">See it</a></li>)}</ul>
        </section>
      )}
      {business && !own && <p className="hint">Payrolls you create are signed by a separate business wallet in this browser: <span className="address">{short(business.publicKey())}</span>.</p>}
    </>
  );
}
