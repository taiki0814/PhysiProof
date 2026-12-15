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
