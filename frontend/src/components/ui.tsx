import type { ReactNode } from "react";

export function Container({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`mx-auto w-full max-w-6xl px-5 sm:px-8 ${className}`}>{children}</div>;
}

export function PageHeader({
  eyebrow,
  title,
  dek,
  children,
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  dek?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="border-b border-rule bg-surface">
      <Container className="py-10 sm:py-12">
        {eyebrow && <div className="eyebrow mb-3">{eyebrow}</div>}
        <h1 className="serif text-[2.25rem] font-semibold leading-[1.1] tracking-tight text-ink sm:text-[2.75rem]">
          {title}
        </h1>
        {dek && <p className="mt-3 max-w-2xl text-lg leading-relaxed text-ink-muted">{dek}</p>}
        {children}
      </Container>
    </header>
  );
}

export function SectionHeading({
  id,
  eyebrow,
  title,
  aside,
  children,
}: {
  id?: string;
  eyebrow?: ReactNode;
  title: ReactNode;
  aside?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-2 border-b border-ink pb-3">
      <div>
        {eyebrow && <div className="eyebrow mb-1.5">{eyebrow}</div>}
        <h2 id={id} className="serif scroll-mt-32 text-2xl font-semibold tracking-tight text-ink">
          {title}
        </h2>
        {children && <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-ink-muted">{children}</p>}
      </div>
      {aside && <div className="text-sm">{aside}</div>}
    </div>
  );
}

const CALLOUT_TONES = {
  error: "border-unfavourable",
  info: "border-accent",
  flag: "border-flag bg-flag-soft",
};

export function Callout({
  tone = "info",
  children,
  className = "",
}: {
  tone?: keyof typeof CALLOUT_TONES;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      role={tone === "error" ? "alert" : undefined}
      className={`max-w-2xl border-l-2 bg-surface px-4 py-3 text-sm leading-relaxed text-ink ${CALLOUT_TONES[tone]} ${className}`}
    >
      {children}
    </div>
  );
}

export function TextLink({ href, children, external = false }: { href: string; children: ReactNode; external?: boolean }) {
  return (
    <a
      href={href}
      className="font-medium text-accent underline decoration-accent/30 underline-offset-4 transition-colors hover:decoration-accent"
      {...(external ? { target: "_blank", rel: "noreferrer" } : {})}
    >
      {children}
    </a>
  );
}

export const buttonClass = {
  primary:
    "inline-flex items-center justify-center gap-2 rounded-sm bg-accent px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-accent-strong disabled:bg-rule disabled:text-ink-faint",
  secondary:
    "inline-flex items-center justify-center gap-2 rounded-sm border border-rule-strong bg-surface px-4 py-2.5 text-sm font-medium text-ink transition-colors hover:border-ink",
};

export const inputClass =
  "w-full rounded-sm border border-rule-strong bg-surface px-3.5 py-2.5 text-sm text-ink outline-none transition-colors placeholder:text-ink-faint focus:border-accent focus:ring-2 focus:ring-accent/15";
