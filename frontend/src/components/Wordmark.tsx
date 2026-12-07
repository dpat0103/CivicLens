export default function Wordmark() {
  return (
    <span className="flex items-center gap-2.5">
      <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" className="shrink-0">
        <circle cx="12" cy="12" r="11" fill="var(--accent)" />
        <rect x="6.5" y="12" width="2.6" height="5.5" rx="0.6" fill="#fff" />
        <rect x="10.7" y="9" width="2.6" height="8.5" rx="0.6" fill="#fff" />
        <rect x="14.9" y="6.5" width="2.6" height="11" rx="0.6" fill="#fff" />
      </svg>
      <span className="serif text-[1.2rem] font-semibold tracking-tight text-ink">CivicLens</span>
    </span>
  );
}
