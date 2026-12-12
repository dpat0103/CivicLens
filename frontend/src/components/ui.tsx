import type { ReactNode } from "react";

export function Container({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`mx-auto w-full max-w-[1248px] px-5 sm:px-8 ${className}`}>{children}</div>;
}

export function PageIntro({ kicker, title, children }: {
  kicker: ReactNode;
  title: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="pt-9 pb-7 sm:pt-10 sm:pb-8">
      <div className="kicker">{kicker}</div>
      <h1 className="serif mt-3 text-4xl font-semibold leading-[1.08] tracking-tight sm:text-[3.25rem]">{title}</h1>
      {children && <p className="mt-3 max-w-[54rem] text-pretty text-base leading-relaxed text-ink-muted sm:text-lg">{children}</p>}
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
    <div className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-2 border-b border-rule pb-4">
      <div>
        {eyebrow && <div className="eyebrow mb-1.5">{eyebrow}</div>}
        <h2 id={id} className="serif scroll-mt-36 text-3xl sm:text-[2.15rem] font-semibold tracking-tight text-ink">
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
      className={`max-w-2xl rounded-xl border-l-4 bg-surface px-4 py-3 text-sm leading-relaxed text-ink ${CALLOUT_TONES[tone]} ${className}`}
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
    "inline-flex items-center justify-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-accent-strong disabled:bg-rule disabled:text-ink-faint",
  secondary:
    "inline-flex items-center justify-center gap-2 rounded-xl border border-rule-strong bg-surface px-4 py-2.5 text-sm font-medium text-ink transition-colors hover:border-ink",
};

export const inputClass =
  "w-full rounded-xl border border-rule-strong bg-surface px-3.5 py-3 text-base text-ink outline-none transition-colors placeholder:text-ink-faint focus:border-accent focus:ring-2 focus:ring-accent/15";
