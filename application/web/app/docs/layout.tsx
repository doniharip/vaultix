import Link from "next/link";
import type { ReactNode } from "react";
import { DocsNav, DocsPager } from "@/components/docs-nav";
import { Logo } from "@/components/logo";
import "./docs.css";

export default function DocsLayout({ children }: { children: ReactNode }) {
  return (
    <div className="docs">
      <a href="#docs-text" className="skip">Skip to the text</a>
      <header className="docs-top">
        <Logo />
        <nav aria-label="Main">
          <ul className="nav-links">
            <li><a href="https://github.com/doniharip/vaultix" target="_blank" rel="noreferrer">GitHub</a></li>
            <li><Link href="/demo">Demo</Link></li>
            <li><Link href="/app">Order now</Link></li>
          </ul>
        </nav>
      </header>
      <div className="docs-body">
        <DocsNav />
        <main id="docs-text">
          <article>{children}</article>
          <DocsPager />
        </main>
      </div>
    </div>
  );
}
