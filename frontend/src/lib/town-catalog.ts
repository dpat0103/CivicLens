import catalog from "@/data/town-catalog.json";
import type { Location } from "@/lib/api";

export const townLocations: Location[] = catalog.locations;
export const townRelease = catalog.release;

const byFips = new Map(townLocations.map((town) => [town.fips, town]));

export function findTowns(fips: string[]): Location[] {
  return fips.flatMap((code) => {
    const town = byFips.get(code);
    return town ? [town] : [];
  });
}
