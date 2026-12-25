import { formatUnits, parseUnits } from "viem";

export const usdc = (amount: string | bigint) =>
  `${Number(formatUnits(BigInt(amount), 6)).toLocaleString("en-US", { maximumFractionDigits: 6 })} USDC`;

/** Token amounts in rupiah have 2 decimals. */
export const rupiah = (amount: string | bigint) =>
  `Rp${Number(formatUnits(BigInt(amount), 2)).toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
export const rate = (value: string | number) => `Rp${Number(value).toLocaleString("en-US")}`;
/** USDC (6 decimals) to rupiah (2 decimals), rounded down like the contract does. */
export const toRupiah = (usdcAmount: string | bigint, perUsdc: string | number | bigint) =>
  (BigInt(usdcAmount) * BigInt(perUsdc)) / 10_000n;

export function parseRate(value: string) {
  const text = value.trim();
  if (!/^(\d+|\d{1,3}(,\d{3})+)$/.test(text)) throw new Error("Enter the rate in whole rupiah, such as 16000");
  return BigInt(text.replaceAll(",", ""));
}

/** Accepts 1000, 1,000 and 99.5. Anything ambiguous, such as 1,5 is refused instead of guessed. */
export function parseUsdc(value: string) {
  const text = value.trim();
  if (!/^(\d+|\d{1,3}(,\d{3})+)(\.\d{1,6})?$/.test(text)) throw new Error("Enter a valid USDC amount, such as 100 or 99.5");
  return parseUnits(text.replaceAll(",", ""), 6);
}

export const short = (address: string) => `${address.slice(0, 6)}…${address.slice(-4)}`;
export const time = (seconds: number) =>
  new Date(seconds * 1_000).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });
export const stars = (count: number) => "★".repeat(count) + "☆".repeat(5 - count);

export function span(seconds: number) {
  const s = Math.max(0, Math.floor(seconds));
  const [d, h, m] = [Math.floor(s / 86_400), Math.floor((s % 86_400) / 3_600), Math.floor((s % 3_600) / 60)];
  const unit = (n: number, name: string) => `${n} ${name}${n === 1 ? "" : "s"}`;
  if (d) return h ? `${unit(d, "day")} ${unit(h, "hour")}` : unit(d, "day");
  if (h) return m ? `${unit(h, "hour")} ${unit(m, "minute")}` : unit(h, "hour");
  return m ? unit(m, "minute") : unit(s, "second");
}

export const STATUS_TEXT: Record<string, string> = {
  Created: "Waiting for the client's deposit",
  Active: "In progress",
  Submitted: "Waiting for the client's review",
  Disputed: "Work rejected, in dispute",
  Cancelled: "Cancelled",
  Completed: "Completed",
  Refunded: "Refunded to the client",
  Settled: "Settled by both sides",
  Resolved: "Closed through arbitration",
};

export const OPTION_TEXT: Record<string, string> = {
  Requested: "Waiting for an option seller",
  Active: "Rate locked",
  Exercised: "Used",
  Released: "Ended without being used",
};
