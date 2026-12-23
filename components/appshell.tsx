"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { short } from "@/lib/client.ts";
import { Icon, Logo, type IconName } from "./icons.tsx";
import { LookControls } from "./look.tsx";
import { Foot } from "./shell.tsx";
import { connectOwn, disconnectOwn, useWallet } from "./wallet.tsx";

const LINKS: Array<[string, string, string, IconName]> = [["/app", "Overview", "Overview", "home"], ["/app/payday", "Live payday", "Payday", "payday"], ["/app/trick", "Trick the agent", "Trick", "trick"], ["/app/payroll", "Payroll", "Payroll", "payroll"], ["/app/wallet", "My wallet", "Wallet", "wallet"]];

export function AppShell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const on = (href: string) => (href === "/app" ? path === href : path.startsWith(href) || (href === "/app/wallet" && path.startsWith("/w/")));
  return (
    <div className="shell">
      <aside className="side">
        <Link href="/" className="brand"><Logo />SoraPay</Link>
        <nav aria-label="App">{LINKS.map(([href, long, brief, icon]) => <Link key={href} href={href} aria-current={on(href) ? "page" : undefined}><Icon name={icon} /><span className="long">{long}</span><span className="brief">{brief}</span></Link>)}</nav>
        <Link href="/" className="leave">Back to the website</Link>
      </aside>
      <div className="deck">
        <header className="appbar">
          <Link href="/" className="brand"><Logo />SoraPay</Link>
          <div className="tools">
            <WalletChip />
            <LookControls />
          </div>
        </header>
        <main id="main">{children}</main>
        <Foot />
      </div>
    </div>
  );
}

/** The wallet in the top bar. With a wallet, it opens a small menu: go to it, and connect or disconnect. */
function WalletChip() {
  const { wallet, own } = useWallet("worker");
  const [open, setOpen] = useState(false);
  const path = usePathname(), router = useRouter();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => setOpen(false), [path, own?.address]);
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", key); };
  }, [open]);
  if (wallet === undefined) return null;
  if (!wallet) return <Link href="/app/wallet" className="chip new"><Icon name="wallet" size={19} /><span className="full">Create test wallet</span><span className="few">Create wallet</span></Link>;
  const address = wallet.publicKey();
  const connect = async () => {
    setOpen(false);
    // A refusal or a closed picker needs nothing; anything else is explained on My wallet.
    try { await connectOwn(); } catch (e) { if (!/said no/.test((e as Error).message)) router.push("/app/wallet"); }
  };
  return (
    <div className="walletmenu" ref={box}>
      <button type="button" className="chip" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name="wallet" size={19} />{own && <span className="dot" aria-hidden="true" />}<span className="address">{short(address)}</span>
        <span className="sr">{own ? `, connected with ${own.name}` : ", test wallet"}. Open wallet menu</span>
      </button>
      {open && (
        <div className="menu" role="menu">
          <p className="menu-head">{own ? <><span className="dot" aria-hidden="true" />Connected with {own.name}</> : "Test wallet in this browser"}<span className="address">{short(address)}</span></p>
          <Link role="menuitem" href="/app/wallet">My wallet</Link>
          {own ? <button role="menuitem" type="button" className="danger" onClick={() => { setOpen(false); void disconnectOwn(); }}>Disconnect</button>
            : <button role="menuitem" type="button" onClick={() => void connect()}>Connect my own wallet</button>}
        </div>
      )}
    </div>
  );
}
