"use client";

import { useEffect } from "react";

/** Fades text in as it scrolls into view. Without JavaScript nothing is hidden. */
export function Reveal() {
  useEffect(() => {
    const landing = document.querySelector<HTMLElement>(".landing")!;
    const observer = new IntersectionObserver((entries) => {
      entries.filter((e) => e.isIntersecting).forEach(({ target }, i) => {
        // Items that appear together follow each other instead of moving as one block.
        (target as HTMLElement).style.setProperty("--wait", `${Math.min(i, 6) * 90}ms`);
        target.setAttribute("data-reveal", "in");
        observer.unobserve(target);
      });
    }, { rootMargin: "0px 0px -8% 0px" });
    landing.dataset.armed = "";
    landing.querySelectorAll('[data-reveal]:not([data-reveal="in"])').forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);
  return null;
}

/** Headline whose words come in one after another: a light part, then a bold part. */
export function Headline({ light, bold }: { light: string; bold: string }) {
  const first = light.split(" ");
  const words = (list: string[], from: number) =>
    list.flatMap((word, i) => [<span className="word" key={i} style={{ "--i": from + i } as React.CSSProperties}>{word}</span>, " "]);
  return <>{words(first, 0)}<strong>{words(bold.split(" "), first.length)}</strong></>;
}
