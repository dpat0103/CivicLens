import type { Metadata } from "next";
import PlacesDirectory from "@/components/PlacesDirectory";
import { townLocations } from "@/lib/town-catalog";

export const metadata: Metadata = {
  title: "New Jersey towns",
  description: "Reports for all 564 New Jersey cities, boroughs, townships, towns and villages, by name and county.",
};

export default function PlacesPage() {
  return <PlacesDirectory locations={townLocations} />;
}
