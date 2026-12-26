import Link from "next/link";
import { ROLES } from "@/lib/play";

export default function DemoPage() {
  return (
    <>
      <h1>Choose <strong>your side</strong></h1>
      <p className="lead">You only do the tasks of the role you choose. Everyone else in the deal acts on their own.</p>
      <div className="list">
        {Object.entries(ROLES).map(([id, { name, text, steps }]) => (
          <article className="item" key={id}>
            <div>
              <h2>{name}</h2>
              <p>{text}</p>
              <p className="muted">{steps.length - 1} steps</p>
            </div>
            <Link href={`/demo/${id}`} className="cta solid" aria-label={`Start as ${name}`}>Start</Link>
          </article>
        ))}
      </div>
      <p className="muted real">Want to use the real contracts? <Link href="/app">Open the app</Link>. For now it only runs on a local test blockchain.</p>
    </>
  );
}
