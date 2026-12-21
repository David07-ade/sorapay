import Link from "next/link";
import { Live } from "@/components/live.tsx";

const DAYS = [
  ["Five days before", "Every wallet gets one test cent. A wallet that can't receive it is found now, not on payday."],
  ["The same day", "Anyone who isn't ready gets a link and approves dollars with one tap. SoraPay pays the small deposit their wallet needs."],
  ["Before payday", "If the vault is short, the agent brings the missing amount from another blockchain, and refuses to send it if any address is wrong."],
  ["Payday", "Everyone is paid the exact amount, once. Pay for a wallet that still isn't ready is set aside in that worker's name."],
];

export default function Home() {
  return (
    <>
      <Live />
      <section className="band">
        <div className="split">
          <h2>Money can be ready and payday can still fail.</h2>
          <div>
            <p>On Stellar, a wallet can&rsquo;t receive digital dollars until its owner switches them on. Pay someone who hasn&rsquo;t, and the payment bounces. Most businesses would find that out on payday.</p>
            <p>And when the money sits on another blockchain, one wrong setting can lose it for good. SoraPay catches both before they cost anyone their pay.</p>
          </div>
        </div>
      </section>
      <section className="band">
        <h2>How a payday goes</h2>
        <ol className="days">{DAYS.map(([when, what]) => <li key={when}><h3>{when}</h3><p>{what}</p></li>)}</ol>
      </section>
      <section className="band">
        <div className="split">
          <h2>The agent can&rsquo;t steal, even if someone fools it.</h2>
          <div>
            <p>The agent never chooses who gets paid or how much. The business owner sets that in the contract, and the agent can only say &ldquo;it&rsquo;s payday&rdquo;. We gave a gullible AI the agent&rsquo;s real key so you can check.</p>
            <p><Link className="button" href="/trick">Try to trick it</Link></p>
          </div>
        </div>
      </section>
    </>
  );
}
