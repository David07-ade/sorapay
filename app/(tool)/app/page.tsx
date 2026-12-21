import type { Metadata } from "next";
import { Overview } from "@/components/overview.tsx";
export const metadata: Metadata = { title: "App", description: "Run a live payday, trick the agent, set up a payroll or make a test wallet." };
export default function Page() { return <div className="page"><Overview /></div>; }
