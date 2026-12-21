import type { Metadata } from "next";
import { MyWallet } from "@/components/mywallet.tsx";
export const metadata: Metadata = { title: "My wallet", description: "Create a test wallet and get paid with it." };
export default function Page() { return <div className="page"><MyWallet /></div>; }
