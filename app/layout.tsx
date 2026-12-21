import type { Metadata, Viewport } from "next";
import { Rethink_Sans } from "next/font/google";
import { Air } from "@/components/air.tsx";
import "./globals.css";
import "./scenes.css";

const sans = Rethink_Sans({ subsets: ["latin"], variable: "--sans", display: "swap" });
export const metadata: Metadata = {
  title: { default: "SoraPay: payroll that rehearses payday", template: "%s | SoraPay" },
  description: "SoraPay checks every wallet, brings the money and practises payday before the real day. Its agent can run payroll but can never take the money.",
};
export const viewport: Viewport = { themeColor: [{ media: "(prefers-color-scheme: light)", color: "#c5dff1" }, { media: "(prefers-color-scheme: dark)", color: "#081521" }] };

// Runs before the page is drawn, so nobody sees a flash of the wrong theme or text size.
const LOOK = `try{var d=document.documentElement,t=localStorage.getItem("sorapay:theme");d.dataset.theme=t==="light"||t==="dark"?t:matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";if(localStorage.getItem("sorapay:text")==="large")d.dataset.text="large"}catch(e){document.documentElement.dataset.theme="light"}`;

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={sans.variable} data-theme="light" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: LOOK }} /></head>
      <body><a className="skip" href="#main">Skip to content</a><Air />{children}</body>
    </html>
  );
}
