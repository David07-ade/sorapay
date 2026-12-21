"use client";
import { useEffect, useState } from "react";
import { Icon } from "./icons.tsx";

/** Day or night. */
export function LookControls() {
  const [dark, setDark] = useState(false);
  useEffect(() => setDark(document.documentElement.dataset.theme === "dark"), []);

  const flip = (e: React.MouseEvent<HTMLButtonElement>) => {
    const next = !dark, root = document.documentElement;
    const set = () => { root.dataset.theme = next ? "dark" : "light"; };
    try { localStorage.setItem("sorapay:theme", next ? "dark" : "light"); } catch { /* private window */ }
    setDark(next);
    if (!document.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) return set();
    // The new sky spreads out from the button.
    const b = e.currentTarget.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2;
    const reach = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    void document.startViewTransition(set).ready.then(() => root.animate({ clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${reach}px at ${x}px ${y}px)`] }, { duration: 620, easing: "cubic-bezier(0.4, 0, 0.2, 1)", pseudoElement: "::view-transition-new(root)" })).catch(() => {});
  };
  return (
    <div className="look">
      <button type="button" onClick={flip} aria-label={dark ? "Switch to light mode" : "Switch to dark mode"} title={dark ? "Light mode" : "Dark mode"}><Icon name={dark ? "sun" : "moon"} /></button>
    </div>
  );
}
