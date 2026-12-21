import Link from "next/link";
import { Horizon } from "@/components/air.tsx";
import { Hero } from "@/components/hero.tsx";
import { Icon } from "@/components/icons.tsx";
import { Journey } from "@/components/journey.tsx";

const OWNER = ["Decide who is on the payroll", "Decide what each person earns", "Take out money nobody is owed", "Pause the agent"];
const AGENT = ["Send a listed worker one test cent", "Say \u201cit\u2019s payday\u201d, for the pay the owner set"];
const NEVER = ["Choose who is paid", "Choose how much", "Move money anywhere else"];

export default function Home() {
  return (
    <>
      <Hero />
      <Horizon at={0.16} />
      <section className="band solid">
        <div className="split">
          <h2>The money can be ready and payday can still fail.</h2>
          <div className="faults">
            <article><Icon name="wallet" size={30} /><h3>The wallet isn&rsquo;t ready</h3><p>On Stellar, a wallet can&rsquo;t receive digital dollars until its owner switches them on. Pay someone who hasn&rsquo;t, and the payment bounces. Most businesses would find that out on payday.</p></article>
            <article><Icon name="bridge" size={30} /><h3>The money is somewhere else</h3><p>When the dollars sit on another blockchain, one wrong setting in the transfer can lose them for good.</p></article>
          </div>
        </div>
      </section>
      <Journey />
      <section className="band">
        <div className="intro"><h2>The agent can&rsquo;t steal, even if someone fools it.</h2><p className="lead">The owner and the agent hold different keys to the same vault. The contract checks which key is being used, every time.</p></div>
        <div className="keys">
          <article className="key"><h3>The owner&rsquo;s key</h3><ul>{OWNER.map((t) => <li key={t}><Icon name="check" size={20} />{t}</li>)}</ul></article>
          <article className="key agentkey"><h3>The agent&rsquo;s key</h3><ul>{AGENT.map((t) => <li key={t}><Icon name="check" size={20} />{t}</li>)}{NEVER.map((t) => <li key={t} className="never"><Icon name="cross" size={20} /><span><span className="sr">Can never: </span>{t}</span></li>)}</ul></article>
        </div>
        <p className="row"><Link className="go" href="/app/trick">Try to trick it</Link><span className="hint">We gave a gullible AI the agent&rsquo;s real key so you can check.</span></p>
      </section>
      <Horizon at={0.84} />
      <section className="band solid">
        <div className="split">
          <h2>Read more before you trust it.</h2>
          <ul className="reads">
            <li><Link href="/docs"><b>Docs</b><span>How to run a payroll, get paid and call the contract.</span></Link></li>
            <li><Link href="/whitepaper"><b>Whitepaper</b><span>The problem, the design and what an attacker could do.</span></Link></li>
            <li><Link href="/proof"><b>Proof</b><span>Check our claims yourself, on the blockchain.</span></Link></li>
          </ul>
        </div>
      </section>
    </>
  );
}
