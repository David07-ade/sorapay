// JSON has no big whole numbers, and money must stay exact, so 500000n travels as the text "500000n".
export const pack = (value: unknown): string => JSON.stringify(value, (_, v) => (typeof v === "bigint" ? `${v}n` : v));
export const unpack = <T>(text: string): T => JSON.parse(text, (_, v) => (typeof v === "string" && /^-?\d+n$/.test(v) ? BigInt(v.slice(0, -1)) : v)) as T;
