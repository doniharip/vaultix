import { createHash } from "node:crypto";
import type { Address } from "viem";
import type { Notification } from "./types.ts";

export function notification(event: string, wallet: Address, orderId: number, text: string): Notification {
  const id = createHash("sha256").update(`${event}:${wallet}`).digest("hex").slice(0, 32);
  return { id, wallet, orderId, text, createdAt: Date.now(), read: false };
}
