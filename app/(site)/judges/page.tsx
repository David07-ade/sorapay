import type { Metadata } from "next";
import Link from "next/link";
import { REPO } from "@/lib/links.ts";

export const metadata: Metadata = { title: "For the judges", description: "SoraPay against the four things Stellar Hacks: Full Orbit scores, with something to try for each." };

const STOPS: Array<{ what: string; points: number; claim: string; facts: string[]; go: [string, string]; also: [string, string] }> = [
  { what: "Working product", points: 30, claim: "Run a whole payday in about two minutes.", facts: ["About a dozen real transactions on two blockchains, each one linked", "No wallet, no sign-up, on a phone or a computer", "Leave Chi unready to see pay set aside and collected later"], go: ["/app/payday", "Run a live payday"], also: ["/proof#payday", "See one that already ran"] },
  { what: "Innovation", points: 25, claim: "Payroll tools send money and hope it arrives. This one rehearses.", facts: ["Every wallet is tested with a real cent, days before payday", "Pay that can't arrive is set aside in the worker's name", "The agent's key can start a payment but can't choose who or how much", "An AI turns one sentence into a payroll and explains problems in plain words, but it can't sign anything"], go: ["/app/trick", "Trick the agent"], also: ["/whitepaper", "Read the whitepaper"] },
  { what: "Market fit", points: 25, claim: "For a business that keeps dollars on one blockchain and pays people on Stellar.", facts: ["Paydays every day, week, two weeks or 30 days", "Use your own Stellar wallet (Varial, xBull, Lobstr, Albedo) or a one-tap test wallet", "A worker needs one link and one tap, and never buys a coin", "Money comes over from Arc with Circle's own transfer system"], go: ["/app/payroll", "Set up a payroll"], also: ["/app/wallet", "Be the worker"] },
  { what: "Code quality", points: 20, claim: "Small enough to read, and tested where mistakes cost money.", facts: ["18 contract tests, plus separate tests for the agent's decisions, the transfers and the checks on the AI's answers", "GitHub builds the contract in public", "The program on Stellar is that same file, and you can check it in your browser"], go: ["/proof#fingerprint", "Check the fingerprint"], also: [REPO, "Read the code"] },
];

const IDEAS: Array<[string, string, string, string]> = [
  ["It rehearses payday", "Every worker gets one real cent five days early. A wallet that can't receive dollars is found with days to spare.", "/app/payday", "Watch a rehearsal"],
  ["Its agent can't steal", "The agent's key can only say \u201cit's payday\u201d. Who is paid and how much is the owner's, locked in the contract.", "/app/trick", "Try to fool it"],
  ["Its AI writes, never signs", "One sentence becomes a payroll, and problems come with a message to send. You check it and sign with your own wallet.", "/app/payroll", "Describe a payroll"],
];

export default function Judges() {
  return (
    <div className="page">
      <h1>For the judges</h1>
      <p className="lead">Four things are scored. First, the three ideas SoraPay stands on. Then what we claim for each score, and the quickest way to see it for yourself.</p>
      <ul className="ideas">
        {IDEAS.map(([title, text, href, label]) => <li key={title}><h2>{title}</h2><p>{text}</p><Link href={href}>{label}</Link></li>)}
      </ul>
      <div className="route">
        <div className="line" aria-hidden="true"><svg viewBox="-30 -30 66 60" width="46" height="42"><path d="M34 0L-26 -23L-12 0z" className="wing" /><path d="M34 0L-26 23L-12 0z" className="under" /><path d="M-12 0L34 0L-21 7z" fill="var(--sun)" /></svg></div>
        <ol>
          {STOPS.map((s) => (
            <li key={s.what} className="stop">
              <p className="weight"><b>{s.points}</b> points</p>
              <div className="case"><h2>{s.what}</h2><p className="lead">{s.claim}</p><ul>{s.facts.map((f) => <li key={f}>{f}</li>)}</ul></div>
              <p className="act"><Link className="go" href={s.go[0]}>{s.go[1]}</Link>{s.also[0].startsWith("/") ? <Link href={s.also[0]}>{s.also[1]}</Link> : <a href={s.also[0]}>{s.also[1]}</a>}</p>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
