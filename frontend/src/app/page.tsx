import Link from "next/link";
import LocationSearch from "@/components/LocationSearch";

export default function HomePage() {
  return (
    <main>
      <section className="border-b border-rule bg-surface">
        <div className="mx-auto grid max-w-6xl gap-10 px-6 py-14 lg:grid-cols-[1fr_minmax(0,24rem)] lg:items-center lg:py-20">
          <div>
            <h1 className="serif max-w-xl text-4xl leading-tight tracking-tight text-ink sm:text-5xl">
              How is your New Jersey town changing?
            </h1>
            <p className="mt-5 max-w-xl text-lg leading-relaxed text-ink-muted">
              Explore housing costs, income, and commuting. See what has changed and how nearby towns compare.
            </p>
            <div className="mt-8 max-w-xl">
              <LocationSearch placeholder="Search a town, e.g. Montclair or Princeton" />
            </div>
            <Link href="/places" className="mt-4 inline-block text-sm font-medium text-accent underline underline-offset-4">
              Browse New Jersey towns
            </Link>
          </div>
          <aside className="border border-rule-strong bg-paper p-6 sm:p-8">
            <h2 className="serif text-2xl text-ink">Montclair and Bloomfield</h2>
            <p className="mt-3 text-sm leading-relaxed text-ink-muted">
              Compare rent, income, property taxes, and new housing in two neighboring Essex County towns.
            </p>
            <Link
              href="/compare?fips=3401347500&fips=3401306260"
              className="mt-5 inline-block border border-rule-strong bg-surface px-4 py-2 text-sm font-medium text-accent transition-colors hover:border-accent"
            >
              Open the comparison
            </Link>
          </aside>
        </div>
      </section>
    </main>
  );
}
