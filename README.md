# SoraPay

**Payroll that rehearses payday.** SoraPay checks that every worker's wallet can be paid days before payday, brings the
money over from another blockchain, and pays everyone on time. Its agent runs payroll but can never take the money.

Three ideas, each one you can try:

1. **It rehearses payday.** Five days before payday, every worker gets one real cent. A wallet that can't receive dollars is
   found with days to spare, not by the person who didn't get paid. [Run a live payday](https://sorapay.vercel.app/app/payday)
2. **Its agent can't steal.** The agent's key can only say "it's payday": the owner's key decides who is paid and how much, in
   the contract. We gave a gullible AI that key; [try to talk it into robbing the vault](https://sorapay.vercel.app/app/trick).
3. **Its AI writes, but never signs.** Describe a payroll in one sentence and the AI fills in the form; when someone can't be
   paid, it explains why and writes them a message with their link. The owner checks it and signs with their own wallet
   (Varial, xBull, Lobstr, Albedo) or a one-tap test wallet. [Set up a payroll](https://sorapay.vercel.app/app/payroll)

Built for Stellar Hacks: Full Orbit. It runs on Stellar testnet and Arc Testnet, with pretend money.

## Who it is for

A business that keeps its dollars on one blockchain and pays people on Stellar.

## Try it

Live at **[sorapay.vercel.app](https://sorapay.vercel.app)**. Press "Open the app", then "Run a live payday". It takes about two minutes
and needs no wallet or sign-up. The site also has [docs](https://sorapay.vercel.app/docs), a [whitepaper](https://sorapay.vercel.app/whitepaper),
a page [for the judges](https://sorapay.vercel.app/judges) and a [proof page](https://sorapay.vercel.app/proof).

To be the business or the worker yourself, open **My wallet**: make a test wallet in one tap, or connect your own Stellar
wallet set to Testnet. Albedo works in any browser, phones included, with nothing to install.

## The problem

1. **A Stellar wallet can't receive USDC until its owner approves it** (a trustline). Pay someone who hasn't, and the payment
   fails with `op_no_trust`. Even money set aside for them in a claimable balance
   [can't be claimed](https://developers.stellar.org/docs/build/guides/transactions/claimable-balances) until they do.
   `node scripts/prove-not-ready.mjs` shows this happening on testnet.
2. **One wrong address in a cross-chain transfer loses the money.** Circle
   [warns](https://developers.circle.com/cctp/references/stellar) that USDC sent to Stellar with the wrong recipient settings is
   stuck and can't be recovered.

Both are usually discovered on payday.

## What it does

| When | What happens |
|---|---|
| Five days before payday | The agent sends every worker a $0.01 test payment. A wallet that can't receive it is found now. |
| Straight after | A worker who isn't ready opens a link and approves dollars with one tap. SoraPay sponsors the deposit, so they need no coins, and the account doesn't even have to exist yet. |
| Before payday | If the vault is short, the agent brings the exact shortfall from Arc with Circle's CCTP, straight into the vault. |
| Payday | Everyone is paid the exact amount, once. Pay for a wallet that still can't receive is set aside in that worker's name, and delivered when it can. |

## How to run it

Node 22.18 or newer.

```bash
npm install
node scripts/setup-testnet.mjs   # makes test accounts in .env.local and funds the Stellar one
npm run build && npm start       # http://localhost:3000
```

- The cross-chain part needs free test USDC on Arc: paste the Arc address the setup script prints into
  [faucet.circle.com](https://faucet.circle.com) (USDC, Arc Testnet). If the Arc
  account is empty, vaults are filled from the Stellar account's own test USDC instead (same faucet, Stellar Testnet), and the page
  says so.
- "Trick the agent" needs a free Gemini key: put it in `.env.local` as `GEMINI_API_KEY`. Its vault belongs to our deployment, so
  to try it locally first open your own with `node scripts/deploy.ts path/to/sorapay_payroll.wasm` (get the file from the
  [`contract-build`](https://github.com/David07-ade/sorapay/tree/contract-build) branch).

One command runs a whole payday in the terminal, on the real test networks, and checks the final balances:

```bash
npm run payday            # everyone is ready by payday
npm run payday -- --late  # one worker isn't, so their pay is set aside and collected later
```

Tests: `npm test` for the agent and transfer checks. The contract's tests run on GitHub on every change (`cargo test` in
`contracts/`), and the [report](https://github.com/David07-ade/sorapay/blob/contract-build/tests.txt) is published.

## Check it on the blockchain

Contract IDs and transaction hashes are in [`deployment.json`](deployment.json), and the site's Proof page links to them.
Its fingerprint check compares, in your own browser, the program running on Stellar with the one GitHub built from this source.

## How it works

```
 Arc Testnet              Stellar testnet
 USDC  --CCTP-->  payroll vault (Soroban contract) --> workers
                     ^ owner: who works here, what they earn
                     ^ agent: "rehearse", "pay" and nothing else
```

- **[`contracts/payroll`](contracts/payroll/src/lib.rs)** holds the money and the rules. No function the agent may call takes an amount, and the
  only address it can name is a listed worker's. So an agent that is hacked or fooled can't redirect money.
- **[`lib/plan.ts`](lib/plan.ts)** is the agent's judgement: an ordinary function from the state of a vault to what should happen next. It isn't
  an AI, so the same vault always gets the same answer.
- **[`lib/cctp.ts`](lib/cctp.ts)** builds each transfer and checks every field again before it is signed.
- **[`lib/assist.ts`](lib/assist.ts)** is the AI helper. It reads a payroll from a sentence ("pay Ada $40 and Ben $35 every Friday")
  into the form, and explains in plain words why someone can't be paid, with a message for them that carries their link. It only
  writes words: [`lib/helper.ts`](lib/helper.ts) checks every answer (a wallet address is kept only if the owner typed it), and the
  owner still checks and signs.
- **[`lib/trick.ts`](lib/trick.ts)** is the other AI: a deliberately gullible model with the agent's real key, which visitors try to talk into stealing.
- There is no database. The blockchain is the record. The agent's list of vaults is kept on its own Stellar account.

### Decisions worth knowing

- **Pay that can't be delivered stays in the vault, reserved.** The owner can't withdraw it or remove the worker. The same goes for any
  payday that has passed but hasn't been paid yet. Our first version missed that second case, and running a real payday found it.
- **A failed payment doesn't stop the others.** The contract uses `try_transfer`, so one bad wallet can't block everyone's pay.
- **A vault renews only its own storage.** The simpler call renews the whole program too, which made one rehearsal cost 153 XLM.
- **Time comes from the ledger**, never from a computer's clock.

## What is finished and what isn't

Finished and running live: the contract, the rehearsal, one-tap approval, Arc to Stellar transfers, set-aside pay, the business
dashboard, the daily agent run, the public attack page, connecting your own wallet, and the AI helper.

Not finished, or limited on purpose:

- **Testnet only, and the contract hasn't been audited.**
- The money on Arc belongs to one shared demo account, limited to $0.50 per transfer. In a real product each business would fund
  its own.
- A test wallet lives only in the browser that made it. Your own wallet (Varial, formerly Freighter, xBull, Lobstr, Albedo and
  others, through [Stellar Wallets Kit](https://stellarwalletskit.dev)) must be set to Testnet.
- The AI helper can misread a sentence. That's why it only fills in the form, and why its answers are checked before you see them.
- The shared test money covers a vault's first five paydays, so a daily payroll can't use it all up. After that, send the vault test USDC.
- Worker names are saved only in the business's own browser.
- The agent checks vaults by itself once a day. "Run the agent now" does it on demand.
- If the daily run stops in the middle of a transfer, the money isn't lost, but finishing it needs the transfer's hash.
- Request limits are kept in memory, so they are approximate.

## Credits

Built with Claude Code as a coding assistant. Uses Next.js, React, `@stellar/stellar-sdk`, `soroban-sdk`, `viem`, Circle's CCTP, Google Gemini and the
Rethink Sans typeface.
