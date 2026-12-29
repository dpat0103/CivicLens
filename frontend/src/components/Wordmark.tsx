export default function Wordmark() {
  return (
    <span className="flex items-center gap-2.5">
      <svg width="42" height="42" viewBox="0 0 44 44" aria-hidden="true">
        <circle cx="20" cy="20" r="17" fill="#fff6df" />
        <circle cx="23" cy="16" r="7" fill="#f59936" />
        <path d="M4 19Q14 16 25 24L32 30Q17 43 6 28Z" fill="#58a587" />
        <path d="M8 31Q22 19 36 20Q35 36 20 37Z" fill="#096754" />
        <path d="M12 33Q23 24 36 24" fill="none" stroke="#fff6df" strokeWidth="2" />
        <g fill="none" stroke="currentColor">
          <circle cx="20" cy="20" r="17.5" strokeWidth="3.5" />
          <path d="m33 33 8 8" strokeWidth="5" strokeLinecap="round" />
        </g>
      </svg>
      <span className="serif text-[1.65rem] min-[370px]:text-[1.85rem] font-bold tracking-[-0.05em]">CivicLens</span>
    </span>
  );
}
