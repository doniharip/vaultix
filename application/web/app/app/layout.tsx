import type { Metadata } from "next";
import type { ReactNode } from "react";
import { WalletProvider } from "@/lib/wallet";
import { Header } from "./header";
import { Contracts } from "./network";
import "../demo.css";

export const metadata: Metadata = {
  title: "Vaultix App",
  description: "Escrow in USDC for freelancers, with an option to lock the rupiah rate. Runs on a test network.",
};

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <div className="demo">
      <WalletProvider>
        <Header />
        <main>{children}</main>
        <Contracts />
      </WalletProvider>
    </div>
  );
}
