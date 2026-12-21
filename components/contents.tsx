"use client";
import { useEffect, useState } from "react";

/** The list of sections beside a long page, marking the one being read. */
export function Contents({ items }: { items: Array<[string, string]> }) {
  const [here, setHere] = useState(items[0][0]);
  useEffect(() => {
    const look = () => {
      const past = items.filter(([id]) => (document.getElementById(id)?.getBoundingClientRect().top ?? Infinity) < 170);
      setHere(scrollY > 0 && scrollY + innerHeight >= document.documentElement.scrollHeight - 4 ? items[items.length - 1][0] : (past.at(-1) ?? items[0])[0]);
    };
    look();
    addEventListener("scroll", look, { passive: true });
    return () => removeEventListener("scroll", look);
  }, [items]);
  return <nav className="contents" aria-label="On this page"><ol>{items.map(([id, title]) => <li key={id}><a href={`#${id}`} aria-current={id === here ? "location" : undefined}>{title}</a></li>)}</ol></nav>;
}
export const Print = () => <button type="button" className="plain" onClick={() => window.print()}>Save as PDF</button>;
