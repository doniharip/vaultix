import type { Metadata } from "next";
import type { ReactNode } from "react";

export { Code } from "./docs-nav";

export const docsMeta = (title: string, description: string): Metadata => ({ title: `${title} — Vaultix Docs`, description });

export function Intro({ title, children }: { title: string; children: ReactNode }) {
  return <header className="docs-intro"><h1>{title}</h1><p>{children}</p></header>;
}
export function Table({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
  return (
    <div className="docs-table" tabIndex={0} role="group" aria-label={`Table: ${head.join(", ")}`}>
      <table>
        <thead><tr>{head.map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
        <tbody>{rows.map((row, i) => <tr key={i}>{row.map((cell, j) => <td key={j}>{cell}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}
/** One way an order can go, from left to right. */
export function Path({ label, steps, end }: { label: string; steps: string[]; end: string }) {
  return (
    <div className="path">
      <p>{label}</p>
      <ol>{steps.map((s) => <li key={s}>{s}</li>)}<li className="end">{end}</li></ol>
    </div>
  );
}
