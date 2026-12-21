// One hand for every small picture: 24 units, 1.8 stroke, round ends.
const PATHS = {
  home: "M4 11l8-7 8 7M6 9.500V20h12V9.500", payday: "M12 4v2M5 7l1.500 1.500M19 7l-1.500 1.500M3 15h2M19 15h2M7 15a5 5 0 0 1 10 0M3 19h18",
  trick: "M12 3l7 3v5c0 4.500-3 8-7 10-4-2-7-5.500-7-10V6zM9.500 9.500l5 5M14.500 9.500l-5 5", payroll: "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6",
  wallet: "M4 7h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h11M16 13.500h.01", check: "M5 12.500l4.500 4.500L19 7.500", cross: "M7 7l10 10M17 7L7 17",
  sun: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 2.500v2M12 19.500v2M2.500 12h2M19.500 12h2M5.300 5.300l1.400 1.400M17.300 17.300l1.400 1.400M5.300 18.700l1.400-1.400M17.300 6.700l1.400-1.400",
  moon: "M20 14.500A8.500 8.500 0 0 1 9.500 4 8.500 8.500 0 1 0 20 14.500z", lock: "M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3", bridge: "M3 17h18M5 17V9M19 17V9M5 10c4 5 10 5 14 0",
  chat: "M4 5h16v11H11l-4 4v-4H4z", coin: "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16M14.500 9.500c-1-1.300-5-1.200-5 .8s5 1.200 5 3.200-4 2.200-5 .8M12 7.500v9", people: "M9 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6M3.500 19c0-3 2.500-5 5.500-5s5.500 2 5.500 5M16 6a2.500 2.500 0 0 1 0 5M17 14c2 .500 3.500 2.300 3.500 5",
  menu: "M4 7h16M4 12h16M4 17h16",
} as const;
export type IconName = keyof typeof PATHS;
export const Icon = ({ name, size = 22 }: { name: IconName; size?: number }) => <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATHS[name]} /></svg>;
export const Logo = () => <svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true"><path d="M7 19a9 9 0 0 1 18 0z" fill="var(--sun)" /><path d="M3 24h26" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" /></svg>;
