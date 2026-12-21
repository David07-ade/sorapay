"use client";
import { useEffect, useState } from "react";
import { Icon } from "./icons.tsx";

const keep = (key: string, value: string) => { try { localStorage.setItem("sorapay:" + key, value); } catch { /* private window */ } };

/** Day or night, and larger text, for anyone who finds the page hard to read. */
export function LookControls() {
  const [dark, setDark] = useState(false);
  const [large, setLarge] = useState(false);
  useEffect(() => {
    const d = document.documentElement.dataset;
    setDark(d.theme === "dark");
    setLarge(d.text === "large");
  }, []);

  const flip = (e: React.MouseEvent<HTMLButtonElement>) => {
    const next = !dark, root = document.documentElement;
    const set = () => { root.dataset.theme = next ? "dark" : "light"; };
    keep("theme", next ? "dark" : "light");
    setDark(next);
    if (!document.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) return set();
    // The new sky spreads out from the button.
    const b = e.currentTarget.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2;
    const reach = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    void document.startViewTransition(set).ready.then(() => root.animate({ clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${reach}px at ${x}px ${y}px)`] }, { duration: 620, easing: "cubic-bezier(0.4, 0, 0.2, 1)", pseudoElement: "::view-transition-new(root)" })).catch(() => {});
  };
  const grow = () => {
    const next = !large;
    if (next) document.documentElement.dataset.text = "large"; else delete document.documentElement.dataset.text;
    keep("text", next ? "large" : "normal");
    setLarge(next);
  };
  return (
    <div className="look">
      <button type="button" onClick={grow} aria-pressed={large} aria-label="Larger text" title="Larger text"><span aria-hidden="true">A<b>A</b></span></button>
      <button type="button" onClick={flip} aria-label={dark ? "Switch to light mode" : "Switch to dark mode"} title={dark ? "Light mode" : "Dark mode"}><Icon name={dark ? "sun" : "moon"} /></button>
    </div>
  );
}
