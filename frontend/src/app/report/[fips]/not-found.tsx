import Link from "next/link";
import { Container, buttonClass } from "@/components/ui";

export default function NotFound() {
  return (
    <main>
      <Container className="py-24">
        <div className="eyebrow">Not found</div>
        <h1 className="serif mt-3 text-3xl font-semibold tracking-tight text-ink">No town matches that code</h1>
        <p className="mt-3 max-w-lg text-ink-muted">
          CivicLens covers all 564 New Jersey municipalities. Find the town by name instead.
        </p>
        <Link href="/places" className={`mt-6 ${buttonClass.primary}`}>
          Browse towns
        </Link>
      </Container>
    </main>
  );
}
