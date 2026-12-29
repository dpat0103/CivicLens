import { comparePublishedTowns } from "@/lib/published-comparison";
import { findTowns } from "@/lib/town-catalog";

export async function GET(request: Request) {
  const fips = new URL(request.url).searchParams.getAll("fips");
  if (fips.length < 2 || fips.length > 6 || new Set(fips).size !== fips.length) {
    return Response.json({ detail: "Choose two to six different towns." }, { status: 400 });
  }

  const locations = findTowns(fips);
  if (locations.length !== fips.length) {
    return Response.json({ detail: "One or more towns could not be found." }, { status: 404 });
  }

  return Response.json(await comparePublishedTowns(locations));
}
