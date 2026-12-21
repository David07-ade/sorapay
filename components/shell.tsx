"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [["/", "Live payday"], ["/trick", "Trick the agent"], ["/business", "For business"], ["/proof", "Judges and proof"]] as const;

export const Logo = () => (
  <svg viewBox="0 0 32 32" width="28" height="28" aria-hidden="true"><path d="M7 19a9 9 0 0 1 18 0z" fill="var(--sun)" /><path d="M3 24h26" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" /></svg>
);

export function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const on = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));
  return (
    <>
      <a className="skip" href="#main">Skip to content</a>
      <header className="top">
        <Link href="/" className="brand"><Logo />SoraPay</Link>
        <nav aria-label="Main">{LINKS.map(([href, label]) => <Link key={href} href={href} aria-current={on(href) ? "page" : undefined}>{label}</Link>)}</nav>
      </header>
      <main id="main">{children}</main>
      <footer className="foot">
        <p>SoraPay runs on Stellar&rsquo;s test network with pretend money. The contract hasn&rsquo;t been audited.</p>
        <p><a href="https://github.com/David07-ade/sorapay">Source code</a></p>
      </footer>
    </>
  );
}
