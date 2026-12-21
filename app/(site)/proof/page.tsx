import type { Metadata } from "next";
import Link from "next/link";
import deployment from "@/deployment.json";
import { Fingerprint } from "@/components/fingerprint.tsx";
import { Icon } from "@/components/icons.tsx";
import { arcAddress } from "@/lib/bridge.ts";
import { contractUrl, dollars, txUrl, view } from "@/lib/chain.ts";
import { REPO, code } from "@/lib/links.ts";
import { agentKey } from "@/lib/server.ts";

export const metadata: Metadata = { title: "Proof", description: "Check every claim SoraPay makes, on the blockchain." };
export const dynamic = "force-dynamic";

const TESTS = "contracts/payroll/src/test.rs";
const RULES: Array<[string, string, string, number]> = [
  ["The agent can't choose who is paid or how much", "None of the functions it may call takes an amount, and only listed workers can be named.", "a stranger is never paid", 194],
  ["Nobody is paid twice for the same payday", "The contract counts paydays for each worker. A missed one is still owed.", "pays the exact amount once per payday", 65],
  ["The owner can't take back pay that's owed", "Pay for every payday that has passed is locked, and a worker who is owed money can't be removed.", "the owner cannot take or cancel pay that is owed", 149],
  ["One bad wallet can't stop everyone's pay", "Pay that can't be delivered is set aside in that worker's name. Anyone may trigger its delivery, but only to them.", "pay that cannot be delivered is set aside and released later", 130],
  ["Only the agent can run payday", "A stranger who calls the same function is turned away, and the owner can pause the agent.", "only the agent can run payday", 222],
];
const arc = (hash: string) => `https://explorer.testnet.arc.io/tx/${hash}`;
/** One recorded payday, run with `npm run payday -- --late`. */
const RUN: Array<[string, string, string, "late"?]> = [
  ["Vault created", "Its workers, pay and payday are set.", txUrl("1b7086e837133f6f0df6f5b90f513efd6ac6bf4072497dc83939f5087ef5456b")],
  ["Money left Arc", "Exactly what the vault was missing.", arc("0x33e36db18095788affc29a0670359bd2a59e9705bdfd1bd0006efb82a8c20324")],
  ["Money landed on Stellar", "Straight into the vault.", txUrl("5d9c64919704f73d0fc94b9b3ed8697a5f155a4891a321ca59f2a4d7c56059c0")],
  ["Chi's test cent bounced", "The wallet wasn't ready, and now everyone knows.", txUrl("1042b96d06ca9da505804279ed48fc6000f46e61929080623314a7d2f39a700e"), "late"],
  ["Ada was paid", "On payday, in full.", txUrl("3dbcae5d06e8daeb37118338afa507dc17fe086484ee0d448736e7275034e76b")],
  ["Ben was paid", "On payday, in full.", txUrl("968bf1368177c56a763510d0cbb92bb76914d2a2245af426399d41de22c7f860")],
  ["Chi's pay was set aside", "Still not ready, so the pay was kept in Chi's name.", txUrl("4a240eb4b0b6c6211e6bb4aef3de6797040e3d20f6aac4d49aa22cf31612b281"), "late"],
  ["Chi collected it", "After saying yes to dollars.", txUrl("399e2388bc49c2e2665d9a1ab89f3e52c00611dee3519195c56ee4ffee796619")],
];
const REAL = [["lock", "The contract", "Running on Stellar's test network"], ["bridge", "The transfers", "Circle moves the dollars from Arc to Stellar"], ["trick", "The refusals", "Each one comes from the contract"], ["chat", "The AI", "It holds the agent's real key and really tries"]] as const;
const PRETEND = [["coin", "The money", "Free test dollars that can't be spent"], ["people", "Ada, Ben and Chi", "Accounts we open for you when you press start"], ["payroll", "The size of their pay", "A few cents, so the test money lasts"]] as const;

export default async function Proof() {
  const held = await view<bigint>(deployment.showcase, "available").catch(() => null);
  const agent = agentKey().publicKey();
  return (
    <div className="page">
      <h1>Don&rsquo;t take our word for it.</h1>
      <p className="lead">Everything SoraPay does happens on public test networks, so you can check each claim without trusting us.</p>

      <section className="panel" id="fingerprint">
        <h2>Is the code on GitHub the code that&rsquo;s running?</h2>
        <p>Every program has a fingerprint of 64 characters. Change one letter of the code and the whole fingerprint changes.</p>
        <Fingerprint vault={deployment.showcase} />
      </section>

      <section className="panel" id="payday">
        <h2>One payday, start to finish</h2>
        <p>Chi wasn&rsquo;t ready in this one. Open any step to see it on the blockchain.</p>
        <ol className="film">{RUN.map(([what, why, href, late]) => <li key={what} className={late}><a href={href} target="_blank" rel="noreferrer"><b>{what}</b><span>{why}</span></a></li>)}</ol>
      </section>

      <section className="panel">
        <h2>What the contract guarantees</h2>
        <table className="ledger">
          <thead><tr><th scope="col">The promise</th><th scope="col">How it&rsquo;s kept</th><th scope="col">The test that checks it</th></tr></thead>
          <tbody>{RULES.map(([rule, how, test, line]) => <tr key={rule}><th scope="row">{rule}</th><td>{how}</td><td data-label="Test"><a href={code(TESTS, line)}>{test}</a></td></tr>)}</tbody>
        </table>
      </section>

      <section className="panel">
        <h2>Check it yourself</h2>
        <table className="ledger">
          <thead><tr><th scope="col">What</th><th scope="col">Where to look</th></tr></thead>
          <tbody>
            <tr><th scope="row">The vault people try to rob{held !== null && <small>Holds ${dollars(held)} right now</small>}</th><td><a className="address" href={contractUrl(deployment.showcase)}>{deployment.showcase}</a></td></tr>
            <tr><th scope="row">The agent&rsquo;s account</th><td><a className="address" href={`https://stellar.expert/explorer/testnet/account/${agent}`}>{agent}</a></td></tr>
            <tr><th scope="row">Where the money starts, on Arc</th><td><a className="address" href={`https://explorer.testnet.arc.io/address/${arcAddress()}`}>{arcAddress()}</a></td></tr>
            <tr><th scope="row">When the contract went live</th><td><a href={txUrl(deployment.upload)}>Code uploaded</a>, then <a href={txUrl(deployment.deploy)}>vault created</a></td></tr>
            <tr><th scope="row">The contract&rsquo;s test results</th><td><a href={`${REPO}/blob/contract-build/tests.txt`}>The report GitHub publishes</a></td></tr>
          </tbody>
        </table>
      </section>

      <section aria-labelledby="real">
        <h2 id="real">What&rsquo;s real and what&rsquo;s pretend</h2>
        <div className="worlds">
          <article className="real"><h3>Real</h3><ul>{REAL.map(([icon, what, why]) => <li key={what}><Icon name={icon} size={26} /><div><b>{what}</b><span>{why}</span></div></li>)}</ul></article>
          <article className="pretend"><h3>Pretend</h3><ul>{PRETEND.map(([icon, what, why]) => <li key={what}><Icon name={icon} size={26} /><div><b>{what}</b><span>{why}</span></div></li>)}</ul></article>
        </div>
        <p className="row"><Link className="go" href="/app/payday">Run a live payday</Link></p>
      </section>
    </div>
  );
}
