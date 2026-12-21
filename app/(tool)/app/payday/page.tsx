import type { Metadata } from "next";
import { Live } from "@/components/live.tsx";
export const metadata: Metadata = { title: "Live payday", description: "Watch a whole payday run on two test blockchains in about two minutes." };
export default function Page() { return <div className="page"><Live /></div>; }
