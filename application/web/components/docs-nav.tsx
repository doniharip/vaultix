"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { DOCS } from "@/lib/docs-pages";

export function DocsNav() {
  const path = usePathname();
  const menu = useRef<HTMLDetailsElement>(null);
  // On a phone the menu covers the text, so it closes after a choice.
  useEffect(() => {
    if (menu.current) menu.current.open = false;
  }, [path]);
  const current = DOCS.flatMap((g) => [...g.pages]).find(([href]) => href === path)?.[1] ?? "Docs";
  const groups = DOCS.map((group) => (
    <div key={group.title}>
      <h2>{group.title}</h2>
      <ul>
        {group.pages.map(([href, title]) => (
          <li key={href}><Link href={href} aria-current={href === path ? "page" : undefined}>{title}</Link></li>
        ))}
      </ul>
    </div>
  ));
  return (
    <>
      <nav className="docs-side" aria-label="Docs">{groups}</nav>
      <details className="docs-menu" ref={menu}>
        <summary>{current}</summary>
        <nav aria-label="Docs">{groups}</nav>
      </details>
    </>
  );
}

export function DocsPager() {
  const path = usePathname();
  const pages = DOCS.flatMap((g) => [...g.pages]);
  const index = pages.findIndex(([href]) => href === path);
  const [before, after] = [pages[index - 1], pages[index + 1]];
  return (
    <nav className="docs-pager" aria-label="Previous and next page">
      {before && <Link href={before[0]}><span>Previous</span>{before[1]}</Link>}
      {after && <Link href={after[0]} className="next"><span>Next</span>{after[1]}</Link>}
    </nav>
  );
}

export function Code({ children, label }: { children: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  const text = children.trim();
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      return;
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1_500);
  }
  return (
    <figure className="code">
      <figcaption><span>{label}</span><button type="button" onClick={copy} aria-label={label ? `Copy: ${label}` : "Copy the code"}><span aria-live="polite">{copied ? "Copied" : "Copy"}</span></button></figcaption>
      <pre tabIndex={0}><code>{text}</code></pre>
    </figure>
  );
}
