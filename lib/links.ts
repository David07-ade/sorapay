export const REPO = "https://github.com/David07-ade/sorapay";
export const code = (path: string, line?: number) => `${REPO}/blob/main/${path}${line ? `#L${line}` : ""}`;
