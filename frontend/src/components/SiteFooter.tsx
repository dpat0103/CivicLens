import Link from "next/link";
import { Container } from "@/components/ui";
import Wordmark from "@/components/Wordmark";
import { NAV, SOURCES } from "@/lib/site";

export default function SiteFooter() {
  return (
    <footer className="mt-24 border-t border-rule bg-surface">
      <Container className="grid gap-10 py-12 md:grid-cols-[1.2fr_1fr_1.4fr]">
        <div>
          <Wordmark />
          <p className="mt-3 max-w-xs text-sm leading-relaxed text-ink-muted">
            Housing costs, incomes, taxes and new construction for every New Jersey municipality.
          </p>
        </div>

        <nav aria-label="Footer">
          <div className="eyebrow">Explore</div>
          <ul className="mt-3 space-y-2 text-sm">
            {NAV.map(({ href, label }) => (
              <li key={href}>
                <Link href={href} className="text-ink-muted transition-colors hover:text-ink">
                  {label}
                </Link>
              </li>
            ))}
            <li>
              <a href="https://github.com/dpat0103/CivicLens" className="text-ink-muted transition-colors hover:text-ink">
                Source code
              </a>
            </li>
          </ul>
        </nav>

        <div>
          <div className="eyebrow">Data sources</div>
          <ul className="mt-3 space-y-3 text-sm">
            {SOURCES.map((source) => (
              <li key={source.name}>
                <a href={source.href} className="font-medium text-ink transition-colors hover:text-accent">
                  {source.name}
                </a>
                <span className="block text-ink-muted">{source.detail}</span>
              </li>
            ))}
          </ul>
        </div>
      </Container>
      <div className="border-t border-rule">
        <Container className="py-5 text-xs text-ink-faint">
          CivicLens is an independent project and is not affiliated with any government agency.
        </Container>
      </div>
    </footer>
  );
}
