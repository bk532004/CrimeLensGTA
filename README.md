# CrimeLens GTA — Public Edition (v1.1)

An independent criminology and data analytics portfolio project by Beniamin Kowal. Explore police-reported crime rates and incident counts from 2015–2025 across Toronto, Peel, York, Durham and Halton. This edition uses a **fixed, public-data snapshot**, not a live incident feed or a police reporting system.

## Features

- Interactive Leaflet map with five police-service-area approximations and region selection.
- Search and select 312 published offence categories; choose any of the eleven reference years.
- Historical rate charts, police-service comparison table and CSV downloads.
- Browser-calculated statistical analyst: select up to three offence categories, one or more services, years and a comparison type; view calculated figures and the underlying evidence rows, and download both as Excel-compatible CSV files.
- No PostgreSQL, Deno API process, Ollama, model weights, database credentials or account required to use the published dashboard.

The separately maintained local edition uses a PostgreSQL/Deno backend and local Qwen AI for question interpretation. The public edition always provides **explicit analysis controls** and an optional public, rate-limited OpenAI question interpretation pilot protected by Cloudflare Turnstile (see PUBLIC_AI_SETUP.md). The model returns a validated analysis plan, not statistics. Calculations and chart rendering run in the visitor's browser. The AI feature is disabled unless a separately deployed backend and public Turnstile site key are configured. The free manual analyst remains available if AI allowances are exhausted.

## Preview locally (Windows/Deno)

Extract this complete project into a **new folder**, or replace only the separate public edition after backing it up. Do not overwrite the full local project's Frontend.

Open PowerShell inside the extracted folder (the folder containing package.json):

```powershell
deno install --frozen
deno task build
deno task preview
```

Open http://127.0.0.1:4173/. Nothing else needs to be running. Press Ctrl+C to stop the preview.

If you use Node.js 24 instead:
```sh
npm ci
node --test tests/*.test.mjs
npm run build
npm run preview
```

## Deploy on GitHub Pages

1. Verify the actual boundary source and data licence/attribution as listed below; confirm all files are appropriate for public redistribution.
2. Create a new public repository (for example, CrimeLensGTA).
3. Commit the project root, including the hidden .github folder, source assets and the supplied lockfiles. Do not commit node_modules or dist, private connection settings, backend database backups, unrelated local working files, or older ArcGIS exports.
4. In repository **Settings → Pages**, select **GitHub Actions** as the publishing source.
5. The included workflow (.github/workflows/deploy.yml) builds and tests the site on pushes to main or by manual action. If Pages was enabled after the first push, use **Actions → Deploy CrimeLens GTA to GitHub Pages → Run workflow**.
6. Wait for the build and deployment jobs to succeed. Open the actual URL shown by GitHub Pages. Test years, search, map, downloads and analytical comparisons from a different device.

The Vite relative base and same-directory data files support the repository URL subdirectory. The website is served by GitHub and does not depend on the developer's PC remaining powered on.

## Data and attribution

**Statistics** — Adapted from Statistics Canada, [Table 35-10-0180-01](https://doi.org/10.25318/3510018001-eng), *Incident-based crime statistics, by detailed violations, police services in Ontario*, reference years 2015–2025. Snapshot exported from the local analytical database December 19, 2026. This does not constitute an endorsement by Statistics Canada of this product. See the [Statistics Canada Open Licence](https://www.statcan.gc.ca/en/terms-conditions/open-licence).

The JSON snapshot has 17,145 aggregate records for the five services and 312 offence labels. It includes year, police-service identifier and name, offence label with code, actual incidents, published crime rate and published annual percentage change in rate. No individual-level records are included. Some service/year/offence combinations are absent; other rows have missing numeric values. Missing figures are not converted to zeros. The public version does not automatically refresh when the source releases new data.

**Boundaries** — Source: [Ontario Municipal Boundaries, Lower and Single Tier](https://data.ontario.ca/dataset/municipal-boundaries/resource/82ce5025-bb37-43bd-8791-2a5eebed329a). Contains information licensed under the [Open Government Licence – Ontario](https://www.ontario.ca/page/open-government-licence-ontario).

The GeoJSON supplied by the project owner was rebuilt from the original downloaded municipal shapefile with QGIS 3.44.16 on December 19, 2026. It selects 24 municipalities (27 land features including three separate island features), groups them by police-service identifier, excludes water polygons and Caledon (OPP), dissolves to five multipart regions and exports to WGS 84 (EPSG:4326), retaining only the service name and identifier. The original shapefile's field names, feature count (685), and sampled OGF identifiers matched the Ontario open-data catalogue; the exact download version was not independently verified. These are municipal land-based approximations, not official police jurisdiction polygons.

## Methods and limitations

- Counts are published police-reported actual incidents; rates are per 100,000 population.
- Published annual rate change compares a given year with its preceding calendar year. Cumulative change is (end rate − start rate) / start rate × 100, rounded to two decimal places; unavailable when the baseline is zero or an endpoint is unavailable.
- Peaks mean the highest *observed* rate within the specified period. Minimum and maximum comparisons exclude missing values and identify ties.
- Categories can overlap and are compared separately. Do not sum subcategories with their totals. A GTA-wide rate cannot be obtained by simply averaging police-service rates.
- Police-reported statistics are descriptive, not causal estimates, predictions, exact crime locations, or indicators of individual safety. The map displays approximate service-area aggregates, not neighbourhood-level risk.
- This independent portfolio project is not endorsed by Western University, Statistics Canada, Ontario, any police service or QGIS.

## Public AI availability and privacy

No visitor account or access code is required. Turnstile verification is required on the server for each AI request. There are no per-network or global daily restrictions. The existing persistent ledger enforces a shared ceiling of 300 lifetime AI attempts, including earlier pilot attempts. Each verified token may reserve only one attempt. The shared cap is not a dollar-denominated spending guarantee. Questions and dashboard context are submitted to OpenAI; verification tokens go to Cloudflare, never to OpenAI. Avoid entering private or identifiable information. The ledger stores daily keyed IP hashes, counters and hashed redeemed verification tokens, not raw IPs or questions.

## Private request analytics (v1.2)

A separately configured private Cloudflare D1 database records each quota-accepted AI attempt (including clarification and errors), its UTC timestamp, outcome, response time, validated comparison scope and token counts when reported. It records attempts, not unique people or completed manual analyses. No public read endpoint exists. Visitors may optionally consent to retaining successful aggregate-statistics question wording; the checkbox is off by default and resets for each submission. Obvious contact details and some identifiers are excluded, but the filter cannot guarantee removal of all personal information. Never enter such information. A daily cleanup clears opted-in text after 30 days (provider backups can retain it longer); structured event metadata is retained for project improvement. Analytics failures do not interrupt the AI service, so recorded counts can be incomplete. Blocked verification or quota requests, draft text and historical pre-analytics submissions are not logged here. The public snapshot and manual dashboard remain unchanged. See ANALYTICS_SETUP.md.

## Software

React, TypeScript, Vite, Leaflet, React Leaflet, Recharts and Lucide icons. QGIS was used independently for boundary preparation, not embedded or required to operate the site. Third-party software and data remain subject to their respective licences. No separate licence for the original project code has been selected by the project owner yet.

## Verification

The supplied JSON and five QGIS features are retained byte-for-byte. Automated tests cover the complete year/offence grid, five service identifiers, tested totals and rankings, known cumulative comparisons, missing values, CSV generation and rejected invalid selections. Additional tests cover AI plan validation, mocked API and verification calls, replay protection, quota enforcement and analysis-specific CSV exports. Run the test and build commands above before deployment. Live API service requires separate deployment and testing. Public hosting is not active until a successful GitHub Pages deployment is complete.
