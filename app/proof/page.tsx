import type { Metadata } from "next";
import Link from "next/link";
import deployment from "@/deployment.json";
import { createHash } from "node:crypto";
import { contractUrl, dollars, readVault, soroban, txUrl } from "@/lib/chain.ts";
import { agentKey } from "@/lib/server.ts";
import { arcAddress } from "@/lib/bridge.ts";

export const metadata: Metadata = { title: "Judges and proof", description: "Check every claim SoraPay makes on the blockchain." };
export const dynamic = "force-dynamic";
const REPO = "https://github.com/David07-ade/sorapay";

const SCORES = [
  ["Working product", "Run a live payday on the front page: about a dozen real transactions on two blockchains, each one linked. No wallet or sign-up.", "/", "Run a live payday"],
  ["Innovation", "Payroll tools send money and hope it arrives. SoraPay tests every wallet days before, sets aside pay that can't arrive, and gives its agent a key that can't steal.", "/trick", "Trick the agent"],
  ["Market fit", "For a business that keeps its money on another blockchain and pays people on Stellar. Workers need one link and one tap, and never have to buy any coins.", "/business", "Set up a payroll"],
  ["Code quality", "18 contract tests and separate tests for the agent's decisions and the transfer checks. GitHub builds the contract in public, and the file on Stellar is that same file.", REPO, "Read the code"],
] as const;

const RULES = [
  ["The agent can't choose who is paid or how much", "None of the functions it may call takes an amount, and only listed workers can be named."],
  ["Nobody is paid twice for the same payday", "The contract counts paydays for each worker. A missed one is still owed."],
  ["The owner can't take back pay that's owed", "Pay for every payday that has passed is locked, and a worker who is owed money can't be removed."],
  ["One bad wallet can't stop everyone's pay", "Pay that can't be delivered is set aside in that worker's name, and anyone may trigger its delivery, but only to them."],
  ["A transfer with a wrong setting is never sent", "The receiving contract, the final address, the token and the fee are all checked again just before signing."],
];

export default async function Proof() {
  const [vault, live, code] = await Promise.all([
    readVault(deployment.showcase).catch(() => null),
    // Hash the program the vault is really running, read from Stellar just now.
    soroban.getContractWasmByContractId(deployment.showcase).then((w) => createHash("sha256").update(w).digest("hex")).catch(() => null),
    fetch(`https://raw.githubusercontent.com/David07-ade/sorapay/contract-build/SHA256SUMS`, { next: { revalidate: 300 } }).then((r) => (r.ok ? r.text() : null)).then((t) => t?.trim().split(/\s+/)[0] ?? null).catch(() => null),
  ]);
  const same = code !== null && code === live;
  return (
    <div className="page">
      <h1>Don&rsquo;t take our word for it.</h1>
      <p className="lead">Everything SoraPay does happens on public test networks, so each claim here can be checked by someone who doesn&rsquo;t trust us.</p>
      <section>
        <h2>For the judges</h2>
        <ul className="scores">
          {SCORES.map(([what, why, href, label]) => <li key={what}><h3>{what}</h3><p>{why}</p><p>{href.startsWith("/") ? <Link href={href}>{label}</Link> : <a href={href}>{label}</a>}</p></li>)}
        </ul>
      </section>
      <section>
        <h2>What the contract guarantees</h2>
        <dl className="rules">{RULES.map(([rule, how]) => <div key={rule}><dt>{rule}</dt><dd>{how}</dd></div>)}</dl>
      </section>
      <section>
        <h2>Check it yourself</h2>
        <dl className="rules">
          <div><dt>The vault people try to rob</dt><dd><a href={contractUrl(deployment.showcase)}>{deployment.showcase}</a>{vault && <> holds ${dollars(vault.available + vault.owed)} right now.</>}</dd></div>
          <div><dt>The contract&rsquo;s fingerprint on Stellar</dt><dd className="mono">{live ?? "Stellar didn't answer. Reload to try again."}</dd></div>
          <div><dt>The file GitHub built from our code</dt><dd>{code ? <><span className="mono">{code}</span><br />{same ? "It's the same file." : live && "A newer build is on GitHub than the one on Stellar."}</> : <a href={`${REPO}/tree/contract-build`}>See the build on GitHub</a>}</dd></div>
          <div><dt>When the contract went live</dt><dd><a href={txUrl(deployment.upload)}>Code uploaded</a>, then <a href={txUrl(deployment.deploy)}>vault created</a></dd></div>
          <div><dt>The agent&rsquo;s account</dt><dd><a href={`https://stellar.expert/explorer/testnet/account/${agentKey().publicKey()}`}>{agentKey().publicKey()}</a></dd></div>
          <div><dt>Where the money starts, on Arc</dt><dd><a href={`https://explorer.testnet.arc.io/address/${arcAddress()}`}>{arcAddress()}</a></dd></div>
        </dl>
      </section>
      <section>
        <h2>What&rsquo;s real and what&rsquo;s pretend</h2>
        <p>The contract, the transfers between blockchains, the refusals and the AI are all real and run live. The money is free test money. In the live payday, Ada, Ben and Chi are accounts we open for you, and their pay is a few test cents.</p>
      </section>
    </div>
  );
}
