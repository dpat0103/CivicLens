const paths = {
  town: "M2 21h20M4 21V9l5-3v15m0-10 6-4 5 4v10M12 9V3h5v5m-4 13v-5h3v5M6.5 12v1m0 3v1",
  chart: "M3 3v18h18M8 16v-5m5 5V5m5 11V8",
  compare: "M3 5h7v15H3zM14 5h7v15h-7zM5 2h3m8 0h3",
  book: "M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14",
  ask: "M21 11c0 5-4 8-9 8a10 10 0 0 1-4-.8L3 20l1-5a8 8 0 0 1-1-4c0-5 4-8 9-8s9 3 9 8ZM8 11h.1m3.9 0h.1m3.9 0h.1",
  arrow: "M4 12h16m-7-7 7 7-7 7",
  search: "M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-2 5 6 6",
  pin: "M20 10q0 5-8 12Q4 15 4 10a8 8 0 0 1 16 0Zm-5 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z",
  map: "M2 6l7-3 6 3 7-3v15l-7 3-6-3-7 3V6Zm7-3v15m6-12v15",
  home: "m2 11 10-9 10 9m-18-1v11h6v-7h4v7h6V10",
  close: "M5 5l14 14M19 5 5 19",
  download: "M12 3v12m-5-5 5 5 5-5M3 16v5h18v-5",
  archive: "M2 8 12 3l10 5H2Zm3 3v7m5-7v7m4-7v7m5-7v7M2 21h20",
  people: "M14 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM2 21v-2a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v2M17 5q5 3 0 6m2 3q3 1 3 6",
  menu: "M3 6h18M3 12h18M3 18h18",
};

export type IconName = keyof typeof paths;

export function Icon({ name, size = 20, className = "" }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg aria-hidden="true" className={`shrink-0 ${className}`} width={size} height={size} viewBox="0 0 24 24"
      fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <path d={paths[name]} />
    </svg>
  );
}
