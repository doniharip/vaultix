"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { Glass } from "@/lib/glass";
import { Logo } from "./logo";

/** One headline per dot. They follow an order from start to finish. */
const SLIDES = [
  ["Lock", "The", "Rate"],
  ["Secure", "Every", "Job"],
  ["Settle", "It", "Fairly"],
] as const;

const Arrow = ({ path }: { path: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={path} />
  </svg>
);

export function Hero() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const glass = useRef<Glass>(null);
  const current = useRef(1);
  const [slide, setSlide] = useState(1);
  const [scene, setScene] = useState<"loading" | "ready" | "failed">("loading");

  useEffect(() => {
    let gone = false;
    import("@/lib/glass")
      .then(({ createGlass }) => {
        if (!gone) glass.current = createGlass(canvas.current!, SLIDES[current.current]!, () => setScene("ready"));
      })
      .catch(() => !gone && setScene("failed"));
    return () => {
      gone = true;
      glass.current?.destroy();
      glass.current = null;
    };
  }, []);

  function show(index: number) {
    current.current = index;
    setSlide(index);
    glass.current?.setLines(SLIDES[index]!);
  }
  function step(direction: 1 | -1) {
    glass.current?.spin(direction);
    show((slide + direction + SLIDES.length) % SLIDES.length);
  }

  return (
    <section className="hero" id="hero">
      <canvas id="scene" ref={canvas} role="img" aria-label="Slowly turning glass cube. Click to pause it for two seconds, drag to rotate." />
      <div className="ui">
        <h1 className="sr-only">Vaultix: secure every job</h1>
        {/* Without WebGL there is no canvas headline, so show it as plain text. */}
        {scene === "failed" && <p className="hero-fallback" aria-hidden="true">{SLIDES[slide]!.map((line) => <span key={line}>{line}</span>)}</p>}
        <header className="nav">
          <Logo />
          <nav aria-label="Main">
            <ul className="nav-links">
              <li><a href="#about">About</a></li>
              <li><a href="#solution">Solution</a></li>
              <li><a href="#simulation">Simulation</a></li>
              <li><Link href="/docs">Docs</Link></li>
              <li><Link href="/app" className="order-now">Order now</Link></li>
            </ul>
          </nav>
        </header>
        <div className="arrows">
          <button className="arrow" onClick={() => step(-1)} aria-label="Previous headline"><Arrow path="M19 12H5M11 6l-6 6 6 6" /></button>
          <button className="arrow" onClick={() => step(1)} aria-label="Next headline"><Arrow path="M5 12h14M13 6l6 6-6 6" /></button>
        </div>
        <div className="dots" role="group" aria-label="Headlines">
          {SLIDES.map((lines, i) => (
            <button key={lines[0]} className={i === slide ? "dot active" : "dot"} aria-label={lines.join(" ")} aria-pressed={i === slide} onClick={() => show(i)} />
          ))}
        </div>
        <p className="tagline">Get paid in USDC.<br />Count on <strong>rupiah.</strong></p>
        <div className="cta-row">
          <Link href="/app" className="cta solid">Order now</Link>
          <Link href="/demo" className="cta">Try the Demo</Link>
          <span className="cta-line" />
          <span className="count" aria-hidden="true">0{slide + 1}</span>
        </div>
        <div className={scene === "loading" ? "loader" : "loader done"} aria-hidden="true">Loading model</div>
      </div>
    </section>
  );
}
