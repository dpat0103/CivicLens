import map from "@/data/town-map.json";

const towns: Record<string, string> = map.towns;

/** Where one town sits in the state. Rendered on the server, so only its own shape is sent. */
export default function TownLocator({ fips, name }: { fips: string; name: string }) {
  const shape = towns[fips];
  if (!shape) return null;
  return (
    <svg
      viewBox={`-12 -12 ${map.width + 24} ${map.height + 24}`}
      className="ml-auto h-32 w-auto sm:h-40"
      role="img"
      aria-label={`Location of ${name} in New Jersey`}
    >
      <path d={map.outline} fill="none" stroke="var(--ink-faint)" strokeWidth={6} />
      {/* The wide stroke keeps the smallest boroughs visible at this size. */}
      <path d={shape} fill="var(--series-2)" stroke="var(--series-2)" strokeWidth={24} strokeLinejoin="round" />
    </svg>
  );
}
