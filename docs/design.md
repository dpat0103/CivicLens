# Design

The visual theme is a Garden State atlas. The home page pairs an illustrated landscape with town search. The warm paper background, evergreen headings and orange rules carry through to the report, directory, rankings, comparison, Ask and methodology pages.

## Who it is for

A New Jersey resident, reporter or council member who wants to know how one town compares with the rest of the state. Most arrive with a town in mind. They should get an answer in one screen and a source for every figure.

## The field

| Product | Strength | Gap CivicLens fills |
|---|---|---|
| [Census Reporter](https://censusreporter.org/) | Headline figure with margin of error, compared in plain words with county, state and nation ("more than 1.5 times the amount in Essex County"). | National, ACS only. No property taxes or construction. No ranking among towns. |
| [NJ DCA Municipal Housing Profile Dashboard](https://www.nj.gov/dca/news/news/2025/20250827.shtml) | Broad housing coverage from state agencies. Ranks the 21 counties. | Power BI embed: slow, hard to link to a view, poor on phones. Ranks counties, not towns. No town-to-town comparison. |
| [Rutgers NJ Data Book](https://njdatabook.rutgers.edu/) | Deep tables for every municipality, county and district. | Custom tables need an account. Little visual explanation of what changed. |
| [Data USA](https://datausa.io/) | Polished profiles that set each place beside its county, state and nation. | National. No NJ-specific sources. |

## What CivicLens does differently

1. **Ranks every municipality.** Each figure on a town report shows where the town falls among all New Jersey towns reporting that period, with the county and state medians. Countywide labour figures rank among counties instead, since every town in a county shares them.
2. **Matches reporting periods.** Comparisons use a period every selected town reports. ACS changes use non-overlapping five-year windows.
3. **Every view has a URL.** Reports, comparisons and rankings restore from the link.
4. **State sources sit beside federal ones.** Property tax bills and construction counts from NJ DCA appear on the same page as Census and BLS figures.
5. **Ask cites or refuses.** Figures come from database queries. Questions outside the data get a refusal, not a guess.

## Information architecture

Primary navigation, in order of how often people need it:

| Tab | Purpose |
|---|---|
| Towns | Find a town. Search, interactive county map, county filter and A–Z town cards. |
| Rankings | Every town sorted by one indicator, filterable by county, downloadable. |
| Compare | Two to six towns side by side on matched periods. |
| Ask | Questions in plain language, answered from the data. |
| Methodology | Sources, periods and caveats. |

The wordmark returns to the home page, so there is no Overview tab. A town report has its own section tabs (Overview, Housing, People, Work, Getting around), sticky under the header.

## Type

- **Source Serif 4** for page and section headings. A text serif with an optical size axis, so it holds up at 40px and 20px. It signals reference publication rather than SaaS.
- **Inter** for interface text, labels, tables and every number. Screen-first, with tabular lining figures (`tnum`) for table columns and proportional figures for large standalone values.
- Numbers are never set in the serif.
- Body copy at 16px, labels at 13–14px, nothing below 12px.

## Colour

Tokens live in `frontend/src/app/globals.css`. Charts read the same CSS variables; no chart hard-codes a hex value.

| Token | Use |
|---|---|
| `ink`, `ink-muted`, `ink-faint` | Text, from headings down to axis labels |
| `rule`, `rule-strong` | Hairlines, table borders, chart gridlines |
| `accent` | Links, focus, the highlighted town in a distribution |
| `favourable`, `unfavourable` | Direction of change, teal and rose rather than green and red so they separate under the common colour-vision deficiencies. Always paired with a sign. |
| `seq-1` to `seq-5` | Teal through gold to orange for increasing values in a distribution |
| `flag` | Demonstration data and reporting gaps |

The distribution palette shows magnitude. It makes no judgment about whether a higher figure is desirable. Filtering preserves the statewide scale. Compare uses separate colours for each town, paired with visible names.

## Charts

- **Trend:** line, 2px, no curve smoothing. Smoothing draws values between survey periods that were never measured. Label the last value; the tooltip carries the rest.
- **Position in the state:** a percentile strip with the middle half shaded gold, the town as an accent marker and the state median as a tick.
- **Rankings:** table with an inline bar per row, plus a histogram above it. Keep Census limits in the table and exclude them from the histogram and bar scale.
- **Comparison:** table with inline bars for matched periods. Omit bars if any selected value is missing or capped.
- No dual axes, no pies, no number on every point. Every chart has a text or table equivalent.

## Copy

- Say what a figure is and when it was measured. Leave caveats that apply everywhere to the Methodology page.
- One short intro per page, at most.
- "Town" in the interface. "Municipality" only where the legal unit matters, as on the Methodology page.
- Code comments explain constraints a reader could not infer (overlapping ACS windows, cold starts, countywide BLS values), not taste.

## Artwork and geography

The home illustration in `frontend/public/garden-state.webp` is an original AI-generated travel print. The landscape is an imagined scene. The county map uses [US Atlas 3.0.1](https://github.com/topojson/us-atlas) from Census Bureau cartographic boundaries. It is a navigation aid.

To recreate `frontend/src/lib/counties.json`, take the county geometries with a FIPS prefix of 34 from `counties-10m.json`, decode the TopoJSON rings and project the longitude and latitude to rounded SVG coordinates with `x = (longitude + 75.6) * 380` and `y = (41.4 - latitude) * 500`. The county name links the outline to the county selector. Town links always use the FIPS code from the API.
