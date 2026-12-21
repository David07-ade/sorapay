import type { Metadata, Viewport } from "next";
import { Rethink_Sans } from "next/font/google";
import { Shell } from "@/components/shell.tsx";
import "./globals.css";

const sans = Rethink_Sans({ subsets: ["latin"], variable: "--sans", display: "swap" });
export const metadata: Metadata = {
  title: { default: "SoraPay: payroll that rehearses payday", template: "%s | SoraPay" },
  description: "SoraPay checks every wallet, brings the money and practises payday before the real day. Its agent can run payroll but can never take the money.",
};
export const viewport: Viewport = { themeColor: "#0e2233" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="en" className={sans.variable}><body><Shell>{children}</Shell></body></html>;
}
