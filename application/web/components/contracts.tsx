"use client";

import { useEffect, useState } from "react";
import { api, type AppConfig } from "@/lib/api";
import { isVerified, Verified } from "./verified";

const BASE_SEPOLIA = 84532;
const EXPLORER = "https://sepolia.basescan.org/address/";

/** The contract addresses come from the backend, so this section appears by itself once they are on the testnet. */
export function Contracts() {
  const [config, setConfig] = useState<AppConfig | null>(null);
  useEffect(() => {
    let gone = false;
    // Without a backend the homepage still works, it just has no contracts to show.
    api<AppConfig>("/config").then((c) => !gone && setConfig(c), () => {});
    return () => {
      gone = true;
    };
  }, []);

  if (config?.chainId !== BASE_SEPOLIA) return null;
  const contracts = [
    ["Escrow", "Holds the payment for every order.", config.escrow],
    ["Options", "Holds the rupiah of option sellers.", config.options],
    ["Mock USDC", "Test token for payments.", config.token],
    ["Mock rupiah", "Test token for options.", config.rupiah],
  ] as const;
  return (
    <section className="block" id="contracts" aria-labelledby="contracts-title">
      <h2 id="contracts-title">Check the <strong>contracts</strong></h2>
      <p className="contracts-intro">Vaultix runs on the Base Sepolia testnet. Open a contract on BaseScan to see its transactions.{contracts.every(([, , address]) => isVerified(address)) && " The source code of all four is verified, so anyone can read it."}</p>
      <ul className="contracts-list">
        {contracts.map(([name, text, address]) => (
          <li key={name}>
            <div><h3>{name} <Verified address={address} /></h3><p>{text}</p></div>
            <a href={EXPLORER + address} target="_blank" rel="noreferrer">{address}<span className="sr-only"> on BaseScan</span></a>
          </li>
        ))}
      </ul>
    </section>
  );
}
