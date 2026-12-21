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

// Runs before the page is drawn, so nobody sees a flash of the wrong theme.
const LOOK = `try{var d=document.documentElement,t=localStorage.getItem("sorapay:theme");d.dataset.theme=t==="light"||t==="dark"?t:matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"}catch(e){document.documentElement.dataset.theme="light"}` +
  // A refresh starts at the top. Browsers would go back to the old spot, which on the tall front page is mid-story.
  `;try{if("scrollRestoration"in history)history.scrollRestoration="manual";var n=performance.getEntriesByType("navigation")[0];if(n&&n.type==="reload"&&!location.hash)addEventListener("load",function(){scrollTo(0,0)})}catch(e){}`;

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={sans.variable} data-theme="light" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: LOOK }} /></head>
      <body><a className="skip" href="#main">Skip to content</a><Air />{children}</body>
    </html>
  );
}
