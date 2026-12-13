"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { API_BASE } from "@/lib/api";
import { Container } from "@/components/ui";
import Wordmark from "@/components/Wordmark";
import { NAV } from "@/lib/site";
import { Icon, type IconName } from "@/components/Icon";

const icons: Record<string, IconName> = {
  "/places": "town", "/rankings": "chart", "/compare": "compare", "/about": "book", "/ask": "ask",
};

export default function SiteHeader() {
  const pathname = usePathname();
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const menuOpen = menuFor === pathname;

  useEffect(() => {
    // Ask still uses the live API. The town directory and Compare use the release files.
    if (pathname === "/ask") fetch(`${API_BASE}/ping`).catch(() => {});
  }, [pathname]);

  const items = NAV.map(({ href, label }) => {
    const active = pathname.startsWith(href) || (href === "/places" && pathname.startsWith("/report/"));
    const ask = href === "/ask";
    return (
      <li key={href} className={ask ? "lg:ml-auto" : ""}>
        <Link href={href} onClick={() => setMenuFor(null)} aria-current={active ? "page" : undefined}
          className={`flex items-center gap-2 rounded-xl px-4 py-3 text-[15px] font-semibold transition-colors ${
            ask ? "justify-center bg-accent px-5 text-white hover:bg-accent-strong"
              : active ? "bg-accent-soft text-accent" : "text-ink-muted hover:bg-accent-soft hover:text-accent"
          }`}>
          <Icon name={icons[href]} size={19} />{ask ? "Ask CivicLens" : label}
        </Link>
      </li>
    );
  });

  return (
    <header
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setMenuFor(null);
      }}
      onKeyDown={(event) => {
        if (menuOpen && event.key === "Escape") {
          setMenuFor(null);
          menuButton.current?.focus();
        }
      }}
      className="sticky top-0 z-40 border-b border-rule bg-[#fffef9]"
    >
      <Container className="flex h-[72px] items-center justify-between gap-2 lg:gap-8">
        <Link href="/" aria-label="CivicLens home" onClick={() => setMenuFor(null)}><Wordmark /></Link>
        <nav aria-label="Main" className="hidden flex-1 lg:block">
          <ul className="flex items-center gap-1 before:mr-auto">{items}</ul>
        </nav>
        <button ref={menuButton} className="flex items-center gap-2 rounded-xl border border-rule p-2.5 text-sm font-semibold lg:hidden"
          aria-expanded={menuOpen} aria-controls="mobile-nav" onClick={() => setMenuFor(menuOpen ? null : pathname)}>
          <Icon name={menuOpen ? "close" : "menu"} /> Menu
        </button>
      </Container>
      {menuOpen && (
        <nav id="mobile-nav" aria-label="Main" className="absolute inset-x-0 max-h-[calc(100dvh-73px)] overflow-auto border-t border-rule bg-surface p-4 shadow-xl lg:hidden">
          <ul className="flex flex-col gap-1">{items}</ul>
        </nav>
      )}
    </header>
  );
}
