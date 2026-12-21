import { dollars, type WorkerState } from "@/lib/chain.ts";

type Look = { text: string; tone: "" | "good" | "warn" };
export function look(w: WorkerState, wallet: string | undefined, began: boolean): Look {
  if (!began) return { text: "Not checked yet", tone: "" };
  if (w.waiting > 0n) return { text: wallet === "ready" ? "Ready now, delivering" : `$${dollars(w.waiting)} set aside`, tone: "warn" };
  if (w.nextDue >= 1) return { text: "Paid", tone: "good" };
  if (w.ready) return { text: "Ready for payday", tone: "good" };
  if (w.rehearsed > 0) return wallet === "ready" ? { text: "Approved, testing again", tone: "" } : { text: "Can't receive dollars", tone: "warn" };
  return { text: "Not checked yet", tone: "" };
}

export function Payslip({ name, worker, wallet, began, children }: { name: string; worker: WorkerState; wallet?: string; began: boolean; children?: React.ReactNode }) {
  const { text, tone } = look(worker, wallet, began);
  return (
    <li className={`slip ${tone}`}>
      <p className="who">{name}</p>
      <p className="amount">${dollars(worker.pay)}</p>
      <p className="status"><Mark tone={tone} />{text}</p>
      {children}
    </li>
  );
}

export function Mark({ tone }: { tone: Look["tone"] }) {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
      {tone === "good" ? <path d="M3 8.5l3.4 3.4L13 5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        : tone === "warn" ? <path d="M8 3v6M8 12.6v.2" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
        : <circle cx="8" cy="8" r="4.5" fill="none" stroke="currentColor" strokeWidth="1.8" />}
    </svg>
  );
}
