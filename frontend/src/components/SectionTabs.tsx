"use client";

import { useEffect, useState } from "react";

/** In-page tabs that follow the reader's scroll position. */
export default function SectionTabs({ sections }: { sections: { id: string; label: string }[] }) {
  const [active, setActive] = useState(sections[0]?.id);

  useEffect(() => {
    const targets = sections.map((s) => document.getElementById(s.id)).filter((el): el is HTMLElement => Boolean(el));
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) setActive(visible[0].target.id);
      },
      { rootMargin: "-120px 0px -60% 0px" },
    );
    targets.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [sections]);

  return (
    <nav aria-label="Report sections" className="sticky top-[73px] z-30 border-b border-rule bg-surface/95 backdrop-blur">
      <ul className="mx-auto flex w-full max-w-[1248px] gap-1 overflow-x-auto px-5 sm:px-8 [scrollbar-width:none]">
        {sections.map((s) => (
          <li key={s.id}>
            <a
              href={`#${s.id}`}
              aria-current={active === s.id ? "true" : undefined}
              className={`relative flex h-12 items-center whitespace-nowrap px-3 text-sm font-medium transition-colors ${
                active === s.id ? "bg-accent-soft text-accent" : "text-ink-muted hover:text-ink"
              }`}
            >
              {s.label}
              {active === s.id && <span className="absolute inset-x-3 bottom-0 h-0.5 bg-accent" />}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
