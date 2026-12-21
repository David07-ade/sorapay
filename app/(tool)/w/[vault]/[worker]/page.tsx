import type { Metadata } from "next";
import { WorkerView } from "@/components/worker.tsx";
export const metadata: Metadata = { title: "Your pay" };
export default async function Page({ params }: { params: Promise<{ vault: string; worker: string }> }) {
  const { vault, worker } = await params;
  return <div className="page narrow"><WorkerView vault={vault} worker={worker} /></div>;
}
