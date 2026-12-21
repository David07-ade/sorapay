"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { short } from "@/lib/client.ts";
import { Icon, Logo, type IconName } from "./icons.tsx";
import { LookControls } from "./look.tsx";
import { Foot } from "./shell.tsx";
import { useWallet } from "./wallet.tsx";

const LINKS: Array<[string, string, string, IconName]> = [["/app", "Overview", "Overview", "home"], ["/app/payday", "Live payday", "Payday", "payday"], ["/app/trick", "Trick the agent", "Trick", "trick"], ["/app/payroll", "Payroll", "Payroll", "payroll"], ["/app/wallet", "My wallet", "Wallet", "wallet"]];

export function AppShell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const { wallet } = useWallet("worker");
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
            {wallet !== undefined && <Link href="/app/wallet" className={wallet ? "chip" : "chip new"}><Icon name="wallet" size={19} />{wallet ? <span className="address">{short(wallet.publicKey())}</span> : <><span className="full">Create test wallet</span><span className="few">Create wallet</span></>}</Link>}
            <LookControls />
          </div>
        </header>
        <main id="main">{children}</main>
        <Foot />
      </div>
    </div>
  );
}
