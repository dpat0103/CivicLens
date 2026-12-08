/** Absolute origin for canonical links, social cards and the sitemap. */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://civic-lens-khaki.vercel.app").replace(/\/$/, "");

/**
 * How long a server render waits for the API before leaving the request to
 * the browser. A warm API answers in well under a second; a sleeping free
 * instance takes 20-60 seconds, which the browser can show progress for.
 */
export const SERVER_FETCH_TIMEOUT_MS = 4000;

export const NAV = [
  { href: "/places", label: "Towns" },
  { href: "/rankings", label: "Rankings" },
  { href: "/compare", label: "Compare" },
  { href: "/ask", label: "Ask" },
  { href: "/about", label: "Methodology" },
];

export const SOURCES = [
  {
    name: "U.S. Census Bureau",
    detail: "American Community Survey 5-year estimates",
    href: "https://www.census.gov/programs-surveys/acs",
  },
  {
    name: "Bureau of Labor Statistics",
    detail: "Local Area Unemployment Statistics, by county",
    href: "https://www.bls.gov/lau/",
  },
  {
    name: "NJ Department of Community Affairs",
    detail: "Property tax bills and construction reports",
    href: "https://www.nj.gov/dca/codes/reporter/",
  },
];
