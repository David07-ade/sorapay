"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { remember, short } from "@/lib/client.ts";
import { Icon } from "./icons.tsx";
import { Town } from "./town.tsx";
import { Robot, VaultDoor } from "./trick.tsx";
import { useWallet } from "./wallet.tsx";

export function Overview() {
  const { wallet, own } = useWallet("worker");
  const [vaults, setVaults] = useState<string[]>([]);
  useEffect(() => setVaults(remember<string[]>("vaults") ?? []), []);
  return (
    <>
      <h1>What would you like to do?</h1>
      <div className="doors">
        <Link href="/app/payday" className="door door-main">
          <Town day={0.42} houses={["lit", "lit", "warn"]} flights={[{ key: "x", kind: "cent", to: 1, p: 0.62 }]} sign="$1,500" names={["Ada", "Ben", "Chi"]} label="A town at dawn, with a test cent on its way to a worker" />
          <span className="door-words"><b>Run a live payday</b><span>Two minutes, two blockchains, nothing to set up. Start here.</span></span>
        </Link>
        <Link href="/app/trick" className="door door-trick">
          <svg viewBox="0 0 420 220" aria-hidden="true"><g transform="translate(290 116) scale(.86)"><VaultDoor /></g><g transform="translate(118 132) scale(.9)"><Robot /></g></svg>
          <span className="door-words"><b>Trick the agent</b><span>Talk a gullible AI into stealing the payroll.</span></span>
        </Link>
        <Link href="/app/payroll" className="door door-small"><Icon name="payroll" size={34} /><span className="door-words"><b>Set up a payroll</b><span>{vaults.length ? `You have ${vaults.length}. Open one, or add another.` : "Pay people every day, week or month."}</span></span></Link>
        <Link href="/app/wallet" className="door door-small"><Icon name="wallet" size={34} /><span className="door-words"><b>{own ? "My wallet" : wallet ? "My test wallet" : "Get a wallet"}</b><span>{wallet ? <span className="address">{short(wallet.publicKey())}</span> : "Make a test wallet in one tap, or connect your own. Be the worker and get paid."}</span></span></Link>
      </div>
    </>
  );
}
