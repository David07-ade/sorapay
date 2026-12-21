import type { Metadata } from "next";
import { Suspense } from "react";
import { Business } from "@/components/business.tsx";
export const metadata: Metadata = { title: "For business", description: "Set up a payroll that rehearses payday." };
export default function Page() {
  return <div className="page"><Suspense><Business /></Suspense></div>;
}
