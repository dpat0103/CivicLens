"""Import published NJ municipal tax bills and housing construction counts."""

import argparse
from math import isfinite

import requests
import xlrd

from app.database import SessionLocal
from app.models import Location
from ingestion.fetch_census import upsert

STATE = "https://www.nj.gov"
CROSSWALK_URL = "https://data.nj.gov/resource/k9xb-zgh4.json"
TAX_HEADER = "average total property taxes (not including credits and deductions)"
MIN_ROWS = {"average_property_tax": 550, "housing_units_authorized": 500, "housing_units_certified": 500}


def municipal_values(
    sheet, code_header: str, value_header: str, breakdown_header: str | None = None
) -> dict[str, float]:
    """Read published numbers. A blank, missing town or nonnumeric cell stays missing.

    The construction workbooks list towns that filed no reports for the year
    with a total of 0 and a blank breakdown, the same shape as DCA's own
    placeholder row for the state office. A town that reported no new units
    has explicit zeros in the breakdown. With ``breakdown_header``, a zero
    total whose breakdown cell is blank is treated as a non-report and left
    missing rather than recorded as 0.
    """
    headers = [code_header, value_header] + ([breakdown_header] if breakdown_header else [])
    for index in range(min(10, sheet.nrows)):
        columns = [str(value).strip().casefold() for value in sheet.row_values(index)]
        if all(header in columns for header in headers):
            code_column = columns.index(code_header)
            value_column = columns.index(value_header)
            breakdown_column = columns.index(breakdown_header) if breakdown_header else None
            break
    else:
        raise ValueError(f"Missing expected headings in {sheet.name}")

    values = {}
    for index in range(index + 1, sheet.nrows):
        code = sheet.cell_value(index, code_column)
        if isinstance(code, float) and code.is_integer():
            code = str(int(code)).zfill(4)
        code = str(code).strip()
        # Older certificate tables carry both the former township and the
        # consolidated Princeton under the same code. Use the current town.
        if code == "1110" and str(sheet.cell_value(index, 1)).strip().casefold() == "princeton twp":
            continue
        value = sheet.cell_value(index, value_column)
        if len(code) != 4 or not code.isdecimal() or not isinstance(value, (int, float)):
            continue
        if not isfinite(value) or value < 0:
            raise ValueError(f"Invalid value for municipality {code} in {sheet.name}")
        if (
            breakdown_column is not None
            and value == 0
            and str(sheet.cell_value(index, breakdown_column)).strip() == ""
        ):
            continue
        if code in values:
            raise ValueError(f"Duplicate municipality {code} in {sheet.name}")
        values[code] = value
    return values


def fetch_rows(start_year: int, construction_end: int, tax_end: int) -> list[dict]:
    with requests.Session() as http:
        response = http.get(CROSSWALK_URL, params={"$limit": 1000}, timeout=30)
        response.raise_for_status()
        crosswalk = {
            row["municipality_code_dca"]: row["municipality_code_fips"]
            for row in response.json()
            if row.get("municipality_code_dca") and row.get("municipality_code_fips")
        }
        rows = []
        for year in range(start_year, max(construction_end, tax_end) + 1):
            short = str(year)[-2:]
            construction = f"{STATE}/dca/codes/reporter/{year}yearly"
            sources = []
            if year <= tax_end:
                tax_file = f"{STATE}/dca/dlgs/resources/Property_Tax/{short}_data/{short}taxes.xls"
                sources.append(
                    (
                        "average_property_tax",
                        "Average Residential Property Tax Bill",
                        "$",
                        tax_file,
                        "Municipal Tax Summary",
                        "municode",
                        TAX_HEADER,
                        None,
                    )
                )
            if year <= construction_end:
                sources.append(
                    (
                        "housing_units_authorized",
                        "Housing Units Authorized",
                        "count",
                        f"{construction}/house_{short}.xls",
                        "house data",
                        "comu code",
                        "total",
                        "onetwo",
                    )
                )
                # The 2023 certificate workbook has conflicting year labels.
                if year != 2023:
                    sources.append(
                        (
                            "housing_units_certified",
                            "Housing Units Certified for Occupancy",
                            "count",
                            f"{construction}/certs_{short}.xls",
                            None,
                            "comu code",
                            "total",
                            "onetwo",
                        )
                    )
            for key, label, unit, url, sheet_name, code_header, value_header, breakdown in sources:
                response = http.get(url, timeout=30)
                response.raise_for_status()
                workbook = xlrd.open_workbook(file_contents=response.content)
                sheet = workbook.sheet_by_name(sheet_name) if sheet_name else workbook.sheet_by_index(0)
                values = municipal_values(sheet, code_header, value_header, breakdown)
                matched = {crosswalk[code]: value for code, value in values.items() if code in crosswalk}
                if len(matched) < MIN_ROWS[key]:
                    raise ValueError(f"Unexpected coverage for {key} in {year}: {len(matched)} towns")
                rows.extend(
                    dict(
                        fips=fips,
                        category="housing",
                        metric_key=key,
                        label=label,
                        unit=unit,
                        value=value,
                        period=year,
                        source="NJ Department of Community Affairs",
                        source_url=url,
                    )
                    for fips, value in matched.items()
                )
    return rows


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--start-year", type=int, default=2019)
    parser.add_argument("--construction-end", type=int, default=2024)
    parser.add_argument("--tax-end", type=int, default=2025)
    args = parser.parse_args()
    if args.start_year < 2019 or args.start_year > min(args.construction_end, args.tax_end):
        parser.error("Use a start year of 2019 or later, at or before both end years.")
    rows = fetch_rows(args.start_year, args.construction_end, args.tax_end)
    with SessionLocal() as db:
        if not db.query(Location.id).first():
            raise SystemExit("Seed Census municipality geography before loading NJ housing data.")
        result = upsert(db, rows)
    print(result)


if __name__ == "__main__":
    main()
