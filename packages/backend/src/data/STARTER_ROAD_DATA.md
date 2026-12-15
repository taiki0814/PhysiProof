# Starter territory road outlines

`starterRoadLoops.ts` is derived from © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). It contains5,169 closed public walking-way and running-track outlines across47 prefectures. Each row is `[OSM way ID, area in square metres, centre latitude, centre longitude, outline in latitude/longitude order]`. Original ways can be inspected at `https://www.openstreetmap.org/way/<ID>`.

The inputs are the same regional Overpass extracts used for `chestCandidates.ts`: OSM data dated2026-10-26 14:35UTC, retrieved from the OpenStreetMap France Overpass instance. See [CHEST_CANDIDATE_DATA.md](./CHEST_CANDIDATE_DATA.md) for the queries, regional coverage and access-tag policy. The generator excludes private/restricted/conditional access, fees, indoor ways, construction and area features. Public running tracks require explicit public walking/access tags. Geometry remains on the actual closed way: it is simplified with a2m RDP tolerance and rounded to six decimal places. No circles, buffered points, car routes or straight-line connectors are invented.

Only non-self-intersecting outlines with3–64 vertices, area3,000–1,000,000㎡ and maximum diameter1,500m survive. Vertices and segment midpoints must lie within one prefecture. This is a map-data filter, not a guarantee that every path is currently open or suitable for every runner; administrators must review the preview and local signs. The bundled outlines are not refreshed by live API calls when drawing candidates, and player GPS never enters this catalogue.

To rebuild with complete public OSM extracts:

```powershell
node node_modules/esbuild/bin/esbuild --bundle --platform=node --format=esm --outfile=tmp/build-starter-road-loops.mjs scripts/build-starter-road-loops.ts
node tmp/build-starter-road-loops.mjs packages/backend/src/data/starterRoadLoops.ts tmp/region-1.json tmp/region-2.json
```

The generator fails if a prefecture has no eligible outline. Runtime size filters and existing occupancy can still leave fewer candidates than requested. Sampling cycles over occupied approximately8km cells before repeating a cell, so the draw is not weighted solely toward dense city centres. Tokyo has657 eligible outlines before size/occupancy filtering. The generated file is about1.35MB raw /421KB gzip; it is loaded only in the Worker, not sent to clients. A preview returns at most100 selected outlines.

## Nationwide supplemental street blocks (2026-12-15)

`0060_starter_street_blocks.sql` adds public-road candidate outlines to D1, rather than adding data to the Worker bundle. It does not publish or replace any live territory. Supplemental geometry uses the existing regional extracts plus cached public Overpass extracts retrieved on2026-12-15 from https://overpass-api.de/api/interpreter and the documented free Asian instance https://ovp.dresel.systems/api-as/interpreter. The latter was used after temporary502/timeouts, never to bypass throttling. `starterStreetSources.json` records each extract's endpoint, bbox and OSM base timestamp. Per-prefecture queries use a public-map seed from the densest existing candidate cluster and a latitude/longitude bbox with0.035degree half-width:

```overpass
[out:json][timeout:30];
way[highway~"^(residential|living_street|unclassified|pedestrian|footway|path)$"](south,west,north,east);
out geom;
```

`fetch-starter-streets.py` caches each complete response, requests sequentially with cooldown, and stops on provider errors. `scripts/lib/street-blocks.ts` traverses bounded faces of a graph joined only by actual shared OSM node IDs. It excludes restricted access and conditional access, fees/indoor/area/construction, bridges/tunnels and non-ground layers. Paths need explicit walking permission. No proximity join or invented closing edge is allowed. Adjacent faces can be united to reach10,000–100,000sqm. Only single polygons without holes,3–64 vertices and the existing same-prefecture/diameter/self-intersection checks survive. Rings exceeding64 vertices use2m RDP on the original points (plus six-decimal rounding); they are rejected if still too detailed. Each database row retains the full source-way ID list, outline and computed area. Shared internal streets disappear on union; the outside boundary remains derived from public road edges.

The same © OpenStreetMap contributors / ODbL1.0 attribution applies. Data filters cannot guarantee present-day walking access or safety. No player GPS, private account data or service keys enter these extracts. To regenerate, bundle/run `scripts/build-starter-supplements.ts` with Node22 after obtaining the complete cached inputs, then run the coverage test and actual Worker nationwide test before deployment. The five reproducible coverage draws per prefecture and47×20 real-D1 fixture test check usable non-overlapping selections, rather than merely counting catalogue rows.
