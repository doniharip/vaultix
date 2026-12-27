import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "@/components/logo";
import { RoleNav } from "./nav";
import "../demo.css";
import "./play.css";

export const metadata: Metadata = {
  title: "Vaultix Demo",
  description: "Try a Vaultix deal as a freelancer, a client, an option seller or the arbiter. No wallet needed.",
};

export default function DemoLayout({ children }: { children: ReactNode }) {
  return (
    <div className="demo play">
      <header className="demo-nav">
        <Logo />
        <RoleNav />
        <Link href="/app" className="cta solid">Order now</Link>
      </header>
      <p className="notice">This is a simulation. It needs no wallet, uses no real money, and saves nothing.</p>
      <main>{children}</main>
    </div>
  );
}
