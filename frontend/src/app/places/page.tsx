import type { Metadata } from "next";
import { connection } from "next/server";
import PlacesDirectory from "@/components/PlacesDirectory";
import { listLocations } from "@/lib/api";
import { SERVER_FETCH_TIMEOUT_MS } from "@/lib/site";

export const metadata: Metadata = {
  title: "New Jersey towns",
  description: "Reports for all 564 New Jersey cities, boroughs, townships, towns and villages, by name and county.",
};

export default async function PlacesPage() {
  // Rendered per request so a build never needs the API; the list itself is
  // cached for a day in lib/api.ts.
  await connection();
  const locations = await listLocations(undefined, { timeoutMs: SERVER_FETCH_TIMEOUT_MS }).catch(() => null);
  return <PlacesDirectory initialLocations={locations} />;
}
