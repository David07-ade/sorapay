"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Logo } from "./icons.tsx";
import { LookControls } from "./look.tsx";

const LINKS = [["/", "Home"], ["/docs", "Docs"], ["/whitepaper", "Whitepaper"], ["/judges", "Judges"], ["/proof", "Proof"]] as const;

export function SiteShell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  return (
    <>
      <header className="top">
        <Link href="/" className="brand"><Logo />SoraPay</Link>
        <nav aria-label="Main">{LINKS.map(([href, label]) => <Link key={href} href={href} aria-current={path === href ? "page" : undefined}>{label}</Link>)}</nav>
        <div className="tools"><LookControls /><Link href="/app" className="button">Open the app</Link></div>
      </header>
      <main id="main">{children}</main>
      <Foot />
    </>
  );
}
export const Foot = () => (
  <footer className="foot">
    <p>SoraPay runs on Stellar&rsquo;s test network with pretend money. The contract hasn&rsquo;t been audited.</p>
    <p className="row"><Link href="/">Home</Link><Link href="/docs">Docs</Link><Link href="/proof">Proof</Link><a href="https://github.com/David07-ade/sorapay">Source code</a></p>
  </footer>
);
