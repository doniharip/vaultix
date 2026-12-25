import type { Metadata } from "next";
import type { ReactNode } from "react";
import { WalletProvider } from "@/lib/wallet";
import { Header } from "./header";
import { Tutorial } from "./tutorial";
import "./demo.css";

export const metadata: Metadata = {
  title: "Vaultix Demo",
  description: "Try the Vaultix escrow as a client, a freelancer, an option seller or the arbiter, with test tokens.",
};

export default function DemoLayout({ children }: { children: ReactNode }) {
  return (
    <div className="demo">
      <WalletProvider>
        <Header />
        <main>{children}</main>
        <Tutorial />
      </WalletProvider>
    </div>
  );
}
