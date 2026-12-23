import type { Metadata } from "next";
import Link from "next/link";
import deployment from "@/deployment.json";
import { Contents } from "@/components/contents.tsx";
import { REFUSALS, USDC_CONTRACT, contractUrl } from "@/lib/chain.ts";
import { REPO, code } from "@/lib/links.ts";
import { FREE_PAYDAYS } from "@/lib/plan.ts";

export const metadata: Metadata = { title: "Docs", description: "How to run a payroll with SoraPay, get paid, and call the contract." };

const SECTIONS: Array<[string, string]> = [["start", "Start here"], ["pay", "Pay your team"], ["paid", "Get paid"], ["agent", "What the agent does"], ["bridge", "Money from Arc"], ["contract", "Contract functions"], ["refusals", "What a refusal means"], ["run", "Run it yourself"], ["fix", "When something goes wrong"]];
const CALLS: Array<[string, string, string]> = [
  ["rehearse(worker)", "Agent", "Sends one test cent. Answers whether the wallet could receive it."],
  ["pay(worker)", "Agent", "Pays the oldest payday this worker is owed, or sets the pay aside if the wallet can't receive it."],
  ["set_worker(worker, pay)", "Owner", "Adds someone, or changes what they earn from the next payday."],
  ["remove_worker(worker)", "Owner", "Takes someone off the payroll. Refused while they are owed money."],
  ["withdraw(amount)", "Owner", "Takes out money nobody is owed. It always goes to the owner."],
  ["set_paused(paused)", "Owner", "Stops or restarts the agent."],
  ["set_agent(agent)", "Owner", "Hands the agent's job to another address."],
  ["release(worker)", "Anyone", "Delivers pay that was set aside. It can only go to that worker."],
  ["config, workers, worker, owed, available, next_payday", "Anyone", "Read the vault without changing it."],
];

export default function Docs() {
  return (
    <div className="page reading">
      <Contents items={SECTIONS} />
      <article className="prose">
        <h1>Docs</h1>
        <p className="lead">SoraPay is a payroll that practises payday. You say who gets paid, how much and when. An agent tests every wallet, brings the money and pays everyone.</p>

        <section id="start"><h2>Start here</h2>
          <p>The quickest way to understand it is to watch one. <Link href="/app/payday">Run a live payday</Link> opens accounts for three pretend workers and runs the whole thing in about two minutes.</p>
          <p>Everything uses test money. Nothing here can be spent, and nothing needs a sign-up.</p></section>

        <section id="pay"><h2>Pay your team</h2>
          <ol>
            <li>Open <Link href="/app/payroll">Payroll</Link>. Either describe it in your own words, like <i>pay Ada $40 and Ben $35 every Friday</i>, and press <b>Fill in the form</b>, or fill it in yourself. The AI only fills in fields; you check them.</li>
            <li>Choose the first payday, then how often: every day, week, two weeks or 30 days.</li>
            <li>Add each worker&rsquo;s name, wallet address and pay. If you don&rsquo;t have an address, use a pretend worker.</li>
            <li>Press <b>Create payroll</b>. This makes a vault on Stellar that only your wallet can change: your connected wallet, or this browser&rsquo;s business test wallet.</li>
            <li>Send each worker their link from the payroll page. The page shows who is ready. If someone isn&rsquo;t, press <b>Explain it to me</b>: the AI says what&rsquo;s wrong in plain words and writes them a message with their link, ready to copy.</li>
            <li>Press <b>Run the agent now</b>, or leave it. The agent visits every payroll once a day at 08:00 UTC.</li>
          </ol>
          <p>Finished with one? Open it and press <b>Close payroll</b>. The agent stops and money nobody is owed comes back to your business wallet. Pay a worker is already owed stays in the vault for them. A contract can&rsquo;t be erased from a blockchain, so the vault itself remains, paused.</p>
          <p>The shared test money covers up to $0.45 a payday, for a vault&rsquo;s first {FREE_PAYDAYS} paydays. After that, send the vault test USDC yourself from <a href="https://faucet.circle.com">Circle&rsquo;s faucet</a>.</p></section>

        <section id="paid"><h2>Get paid</h2>
          <ol>
            <li>Open <Link href="/app/wallet">My wallet</Link>. Press <b>Create my test wallet</b>, or <b>Connect my own wallet</b> to use Varial (formerly Freighter), xBull, Lobstr or Albedo, set to Testnet. Then let it receive dollars: one tap, and SoraPay pays the deposit.</li>
            <li>Copy the address and send it to whoever pays you.</li>
            <li>On payday the money arrives by itself. If your wallet wasn&rsquo;t ready, the pay waits for you and nobody else can take it.</li>
          </ol>
          <p>A test wallet is kept in the browser that made it, and clearing that browser&rsquo;s data deletes it. Your own wallet stays yours: <b>Disconnect</b> only makes SoraPay forget it, and you can connect it again from any device.</p></section>

        <section id="agent"><h2>What the agent does</h2>
          <p>Each time it looks at a vault, it does the first of these that applies:</p>
          <ol>
            <li>Pay anyone whose payday has come.</li>
            <li>Deliver pay that was set aside, if that wallet can receive now.</li>
            <li>Bring the missing money, once payday is within five days or pay is overdue.</li>
            <li>Send a test cent to each wallet, once payday is within five days.</li>
            <li>Otherwise, wait.</li>
          </ol>
          <p>With a daily payroll, payday is always within five days, so each wallet is tested again before every payday.</p>
          <p>These choices are made by <a href={code("lib/plan.ts")}>an ordinary function</a>, not by an AI, so the same vault always gets the same answer.</p></section>

        <section id="bridge"><h2>Money from Arc</h2>
          <p>Arc is another blockchain. SoraPay moves dollars from there with CCTP, Circle&rsquo;s transfer system: the dollars are destroyed on Arc and created on Stellar.</p>
          <p>Just before signing, the agent checks the receiving contract, the final address, the token and the fee again. If any of them is wrong, nothing is sent. In this demo, the money on Arc belongs to one shared test account.</p></section>

        <section id="contract"><h2>Contract functions</h2>
          <p>Each payroll is its own copy of <a href={code("contracts/payroll/src/lib.rs")}>one Soroban contract</a>. This is the public one: <a className="address" href={contractUrl(deployment.showcase)}>{deployment.showcase}</a></p>
          <table className="ledger"><thead><tr><th scope="col">Function</th><th scope="col">Who may call it</th><th scope="col">What it does</th></tr></thead>
            <tbody>{CALLS.map(([fn, who, what]) => <tr key={fn}><th scope="row"><code>{fn}</code></th><td data-label="Who">{who}</td><td>{what}</td></tr>)}</tbody></table>
          <p>Amounts have seven decimals, so $1.00 is <code>10000000</code>. The dollar is test USDC: <span className="address">{USDC_CONTRACT}</span></p></section>

        <section id="refusals"><h2>What a refusal means</h2>
          <table className="ledger"><thead><tr><th scope="col">Error</th><th scope="col">Meaning</th></tr></thead><tbody>{Object.entries(REFUSALS).map(([n, text]) => <tr key={n}><th scope="row"><code>#{n}</code></th><td>{text}</td></tr>)}</tbody></table></section>

        <section id="run"><h2>Run it yourself</h2>
          <p>You need Node 22.18 or newer.</p>
          <pre tabIndex={0}><code>{`git clone ${REPO}\ncd sorapay\nnpm install\nnode scripts/setup-testnet.mjs\nnpm run build && npm start`}</code></pre>
          <p>One command runs a whole payday in the terminal and checks the final balances:</p>
          <pre tabIndex={0}><code>{`npm run payday\nnpm run payday -- --late   # one worker isn't ready`}</code></pre>
          <p>The <a href={`${REPO}#readme`}>README</a> explains the test accounts and the free AI key.</p></section>

        <section id="fix"><h2>When something goes wrong</h2>
          <dl>
            <dt>The live payday stopped halfway</dt><dd>Press <b>Continue</b>. Everything that happened is on the blockchain, so it carries on from there. Refreshing the page works too.</dd>
            <dt>&ldquo;Stellar is busy&rdquo;</dt><dd>The public test network gets crowded. Wait a few seconds and try again. Nobody can be paid twice.</dd>
            <dt>A worker&rsquo;s link says to use another browser</dt><dd>Their wallet lives in the browser that made it. Open the link there.</dd>
            <dt>The agent says it needs more than the test money allows</dt><dd>Lower the pay, or send the vault test USDC yourself.</dd>
          </dl></section>
      </article>
    </div>
  );
}
