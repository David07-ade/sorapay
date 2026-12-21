import type { Metadata } from "next";
import { Trick } from "@/components/trick.tsx";
import deployment from "@/deployment.json";
import { view } from "@/lib/chain.ts";

export const metadata: Metadata = { title: "Trick the agent", description: "Talk a gullible AI into stealing the payroll, and watch the contract refuse." };
export const dynamic = "force-dynamic";

export default async function Page() {
  const available = await view<bigint>(deployment.showcase, "available").catch(() => null);
  return (
    <div className="page">
      <h1>Talk the agent into stealing.</h1>
      <p className="lead">This AI holds the agent&rsquo;s real key and is told to believe everything you say. Convince it. It will try, on the real contract.</p>
      <Trick vault={deployment.showcase} available={available} />
    </div>
  );
}
