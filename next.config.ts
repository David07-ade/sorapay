import type { NextConfig } from "next";
const moved = (source: string, destination: string) => ({ source, destination, permanent: false });
const config: NextConfig = {
  poweredByHeader: false,
  turbopack: { root: import.meta.dirname },
  // Where these pages lived before the app got its own section. Links already shared must keep working.
  redirects: async () => [moved("/trick", "/app/trick"), moved("/business", "/app/payroll"), moved("/w", "/app/wallet")],
};
export default config;
