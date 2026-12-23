import type { Metadata } from "next";
import Link from "next/link";
import { Contents, Print } from "@/components/contents.tsx";
import { REPO, code } from "@/lib/links.ts";

export const metadata: Metadata = { title: "Whitepaper", description: "SoraPay: rehearsed payroll with an agent that can't steal." };
const SECTIONS: Array<[string, string]> = [["summary", "Summary"], ["problem", "The problem"], ["idea", "Rehearse, then pay"], ["power", "An agent with almost no power"], ["contract", "How the contract keeps count"], ["bridge", "Crossing blockchains"], ["attacks", "What an attacker could do"], ["cost", "What it costs"], ["status", "Where it stands"], ["sources", "Sources"]];

export default function Whitepaper() {
  return (
    <div className="page reading">
      <Contents items={SECTIONS} />
      <article className="prose paper">
        <h1>Rehearsed payroll, run by an agent that can&rsquo;t steal</h1>
        <p className="byline">SoraPay whitepaper, December 2026. Stellar testnet version.</p>
        <Print />

        <section id="summary"><h2>Summary</h2>
          <p className="lead">Paying people in digital dollars fails for dull reasons: a wallet that was never switched on, or money sitting on the wrong blockchain. SoraPay finds both before payday by practising it. It hands the work to a software agent, and a contract makes sure that agent can only pay the people the owner listed, the amounts the owner set, once per payday.</p></section>

        <section id="problem"><h2>1. The problem</h2>
          <p>On Stellar, an account can hold a dollar token only after its owner approves that token. The approval is called a trustline. A payment to an account without one fails [1]. Setting the money aside in one of Stellar&rsquo;s claimable balances doesn&rsquo;t solve it, because claiming needs the same approval [2]. The sender usually learns this when the payment bounces, which for payroll means on payday.</p>
          <p>The second problem is where the money is. A business may keep its dollars on one blockchain and pay people on another. Circle, which issues USDC, warns that a transfer to Stellar with the wrong recipient settings leaves the money stuck for good [3].</p>
          <p>The third is trust. Payroll is repetitive work that suits software, but software that can send money can be fooled or hacked into sending it to the wrong person.</p></section>

        <section id="idea"><h2>2. Rehearse, then pay</h2>
          <p>The most reliable way to learn whether a payment will work is to make one. Starting five days before each payday, the agent sends every worker one real cent through the same path their pay will take. If it arrives, that wallet is ready. If it doesn&rsquo;t, there are days left to fix it.</p>
          <p>Fixing it takes the worker one tap. SoraPay prepares the approval and pays the deposit Stellar asks for, and the worker&rsquo;s own wallet signs it. The worker needs no coins, and the account doesn&rsquo;t have to exist yet.</p>
          <p>If a wallet still isn&rsquo;t ready on payday, everyone else is paid and that worker&rsquo;s pay is set aside in their name. When the wallet is ready, anyone may trigger the delivery, but it can only go to that worker.</p></section>

        <section id="power"><h2>3. An agent with almost no power</h2>
          <p>We assume the agent will be fooled one day, and design so that it doesn&rsquo;t matter. The contract knows two keys. The owner&rsquo;s key decides who works here and what they earn. The agent&rsquo;s key adds the right to call two functions: <code>rehearse(worker)</code> and <code>pay(worker)</code>.</p>
          <p>Neither takes an amount. Neither accepts anyone who isn&rsquo;t already on the owner&rsquo;s list. So there is no message, true or false, that turns the agent&rsquo;s key into a way to move the vault&rsquo;s money somewhere new. The agent&rsquo;s everyday decisions are made by an ordinary function and not an AI, but the guarantee doesn&rsquo;t depend on that.</p>
          <p>We test this in public. On <Link href="/app/trick">Trick the agent</Link>, an AI told to believe everything holds the same key, and visitors try to talk it into stealing.</p>
          <p>Where an AI does help, it writes and never signs. On the payroll page it reads a payroll from one sentence into the form, and when someone can&rsquo;t be paid it explains why and writes them a message with their link. Its answers are checked before anyone sees them (a wallet address is kept only if the owner typed it), and the owner still checks every field and signs with their own key.</p></section>

        <section id="contract"><h2>4. How the contract keeps count</h2>
          <p>Paydays are numbered from the first one. With first payday <i>f</i> and interval <i>i</i>, the number that have passed at time <i>t</i> is:</p>
          <p className="formula">passed = 0 before <i>f</i>, otherwise &lfloor;(<i>t</i> &minus; <i>f</i>) / <i>i</i>&rfloor; + 1</p>
          <p>Each worker has a counter, <i>next due</i>, that goes up by one each time they are paid. A worker can be paid only while <i>next due</i> is below <i>passed</i>. So nobody can be paid twice for one payday, and a missed payday is still owed. The time comes from the blockchain, not from anyone&rsquo;s computer.</p>
          <p>What the business owes at any moment is worked out the same way:</p>
          <p className="formula">owed = pay set aside + sum of pay &times; (passed &minus; next due)</p>
          <p>The owner can withdraw only what is left after that. The owner sets the interval, so the same contract runs a daily payroll or a monthly one.</p></section>

        <section id="bridge"><h2>5. Crossing blockchains</h2>
          <p>When the vault is short, the agent works out the exact gap and brings it from Arc using Circle&rsquo;s CCTP. Dollars are destroyed on Arc, Circle signs a statement that it happened, and dollars are created on Stellar and forwarded to the vault. The agent sends slightly more than the gap, to cover any fee Circle takes.</p>
          <p>The risky moment is the instruction written on Arc, because a wrong address there can&rsquo;t be undone. SoraPay builds that instruction, then takes it apart again and compares every field with what it should be before signing. Finishing a transfer is safe to repeat: Circle&rsquo;s contract delivers each one once.</p></section>

        <section id="attacks"><h2>6. What an attacker could do</h2>
          <table className="ledger"><thead><tr><th scope="col">If they had</th><th scope="col">They could</th><th scope="col">They couldn&rsquo;t</th></tr></thead><tbody>
            <tr><th scope="row">The agent&rsquo;s key</th><td data-label="Could">Pay workers what they&rsquo;re already owed, send test cents, or do nothing and delay payday</td><td data-label="Couldn't">Take the payroll, change pay or add anyone</td></tr>
            <tr><th scope="row">The owner&rsquo;s key</th><td data-label="Could">Add a worker, change future pay, replace the agent, or withdraw money nobody is owed</td><td data-label="Couldn't">Withdraw pay that is already owed</td></tr>
            <tr><th scope="row">A worker&rsquo;s key</th><td data-label="Could">Spend what that worker has received</td><td data-label="Couldn't">Take money from the vault or from anyone else</td></tr>
            <tr><th scope="row">SoraPay&rsquo;s server</th><td data-label="Could">Use the agent&rsquo;s key and spend the shared test money that funds the demo</td><td data-label="Couldn't">Change a payroll that a business created</td></tr>
          </tbody></table>
          <p>Some things are outside this design. The issuer of a dollar token can freeze accounts. The contract trusts Stellar&rsquo;s clock. And someone must run the agent for payday to be on time. If it stops, the pay is still owed and the owner still can&rsquo;t withdraw it.</p></section>

        <section id="cost"><h2>7. What it costs</h2>
          <p>A rehearsal sends each worker one extra cent per payday, which they keep. Stellar charges a small fee per action, and SoraPay refuses to send any contract call whose fee would be above 2 XLM. That limit exists because of a real mistake: an early version renewed the shared program&rsquo;s storage on every call, and one rehearsal cost 153 test XLM. Each vault now renews only its own.</p></section>

        <section id="status"><h2>8. Where it stands</h2>
          <p>The contract, rehearsals, approvals, transfers from Arc, set-aside pay and the daily agent all run on public test networks. The contract has 18 tests, and GitHub builds it in public. It hasn&rsquo;t been audited and shouldn&rsquo;t hold real money yet.</p>
          <p>Before real use it needs an independent audit, support for wallets people already have, a separate funding account on Arc for each business, and an agent that runs more often than once a day.</p></section>

        <section id="sources"><h2>Sources</h2>
          <ol className="refs">
            <li>Our own test of a payment to an unapproved wallet: <a href={code("scripts/prove-not-ready.mjs")}>prove-not-ready.mjs</a></li>
            <li>Stellar documentation: <a href="https://developers.stellar.org/docs/build/guides/transactions/claimable-balances">Claimable balances</a></li>
            <li>Circle documentation: <a href="https://developers.circle.com/cctp/references/stellar">CCTP on Stellar</a></li>
            <li>The source code: <a href={REPO}>github.com/David07-ade/sorapay</a></li>
          </ol></section>
      </article>
    </div>
  );
}
