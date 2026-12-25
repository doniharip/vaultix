import type { Agreement } from "./api";
import type { useWallet } from "./wallet";

/** The freelancer records the order on the blockchain. Nothing is deposited yet. */
export async function publish(wallet: Pick<ReturnType<typeof useWallet>, "send">, a: Agreement) {
  await wallet.send("createOrder", a.client, BigInt(a.price), BigInt(a.duration), a.termsHash);
}
