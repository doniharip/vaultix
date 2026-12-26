"use client";

import { Verified } from "@/components/verified";
import { useWallet } from "@/lib/wallet";
import { ChainLink, useAction } from "@/lib/ui";

/** Mainnet stays visible but locked, because no contract has been deployed there. */
export function NetworkSwitch() {
  const { network } = useWallet();
  return (
    <div className="network" role="group" aria-label="Network">
      <button aria-pressed="true">Testnet{network && <small>{network}</small>}</button>
      <button aria-pressed="false" disabled>Mainnet<small>Coming soon</small></button>
    </div>
  );
}

/** Shown while the wallet is on another network than the contracts. */
export function WrongNetwork() {
  const { wrongNetwork, network, switchNetwork } = useWallet();
  const { busy, run, status } = useAction();
  if (!wrongNetwork) return null;
  return (
    <div className="alert" role="alert">
      <p>Your wallet is on another network. Vaultix runs on {network}.</p>
      <button className="cta solid" disabled={busy} onClick={() => run(switchNetwork)}>Switch to {network}</button>
      {status}
    </div>
  );
}

export function Contracts() {
  const { config, explorer, network } = useWallet();
  if (!config || !explorer) return null;
  return (
    <footer className="contracts">
      <p>Contracts on {network}</p>
      <ul>
        {([["Escrow", config.escrow], ["Options", config.options], ["Mock USDC", config.token], ["Mock rupiah", config.rupiah]] as const).map(([name, address]) => (
          <li key={name}>{name} <ChainLink kind="address" value={address} /> <Verified address={address} /></li>
        ))}
      </ul>
      <p>These are test tokens with no value. The contracts have not been audited.</p>
    </footer>
  );
}
