"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { API_BASE } from "@/lib/api";
import { Container } from "@/components/ui";
import Wordmark from "@/components/Wordmark";
import { NAV } from "@/lib/site";

export default function SiteHeader() {
  const pathname = usePathname();
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const menuOpen = menuFor === pathname;

  // The free API host sleeps when idle and takes up to a minute to wake.
  // Start that on the first page view so Compare and Ask respond sooner.
  useEffect(() => {
    fetch(`${API_BASE}/ping`).catch(() => {});
  }, []);

  const isActive = (href: string) => pathname.startsWith(href);

  return (
    <header className="sticky top-0 z-40 border-b border-rule bg-surface/95 backdrop-blur supports-[backdrop-filter]:bg-surface/85">
      <Container className="flex h-14 items-center justify-between gap-6">
        <Link href="/" aria-label="CivicLens home" className="flex items-center gap-3">
          <Wordmark />
          <span className="hidden border-l border-rule pl-3 text-xs font-medium text-ink-faint md:inline">
            New Jersey town data
          </span>
        </Link>

        <nav aria-label="Main" className="hidden sm:block">
          <ul className="flex items-center gap-1">
            {NAV.map(({ href, label }) => {
              const active = isActive(href);
              return (
                <li key={href}>
                  <Link
                    href={href}
                    aria-current={active ? "page" : undefined}
                    className={`relative flex h-14 items-center px-3 text-sm font-medium transition-colors ${
                      active ? "text-ink" : "text-ink-muted hover:text-ink"
                    }`}
                  >
                    {label}
                    {active && <span className="absolute inset-x-3 bottom-0 h-0.5 bg-accent" />}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        <button
          type="button"
          className="-mr-2 flex h-10 items-center gap-2 px-2 text-sm font-medium text-ink sm:hidden"
          aria-expanded={menuOpen}
          aria-controls="mobile-nav"
          onClick={() => setMenuFor(menuOpen ? null : pathname)}
        >
          <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
            {menuOpen ? (
              <path d="M4 4l10 10M14 4L4 14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            ) : (
              <path d="M2.5 5h13M2.5 9h13M2.5 13h13" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            )}
          </svg>
          Menu
        </button>
      </Container>

      {menuOpen && (
        <nav id="mobile-nav" aria-label="Main" className="border-t border-rule bg-surface sm:hidden">
          <ul className="px-5 py-2">
            {NAV.map(({ href, label }) => (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={isActive(href) ? "page" : undefined}
                  className={`block border-b border-rule py-3 text-base last:border-0 ${
                    isActive(href) ? "font-semibold text-ink" : "text-ink-muted"
                  }`}
                >
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </header>
  );
}
