# Verkiezingsuitslagen Nederland

Kaart van verkiezingsuitslagen voor heel Nederland (gemeenteraad 2026 en Tweede Kamer 2025 en 2023). Start met de OpenStreetMap-kaart en de uitslag per gemeente. Zoom in of klik op een gemeente om de stembureaus te zien.

- **Weergaven:** partijscore (% per partij), % volmachten, grootste partij, tweede partij.
- **Deelbare URL:** `#e=tk2025&v=grootste&p=VVD&g=GM0855` (verkiezing, weergave, partij, gemeente). Zonder `e` is dat `gr2026`.
- **Stack:** Vite, TypeScript, Leaflet. Alles is statisch, er is geen backend.

## Bronnen

Open data van de Kiesraad (CC-0):
- `gr2026`: <https://data.overheid.nl/dataset/verkiezingsuitslagen-gemeenteraad-2026> (voorlopig)
- `tk2025`: <https://data.overheid.nl/dataset/verkiezingsuitslag-tweede-kamer-2025> (Deel 2 en Deel 3; Deel 1 is kieskring/landelijk)
- `tk2023`: <https://data.overheid.nl/dataset/verkiezingsuitslag-tweede-kamer-2023> (Deel 2 en Deel 3)

- De EML-zips (`Telling_GR2026_<gemeente>.eml.xml`, `Telling_TK2025_gemeente_<gemeente>.eml.xml`, `Telling_TK2023_gemeente_<gemeente>.eml.xml`) bevatten de stemmen per stembureau. De CSV bevat dat niet.
- Gemeenteraad: `PartijKlassificatie_GR2026.csv` koppelt partijnamen aan landelijke partijen. Alle overige partijen tellen als "Lokale partij". In het detail van een gemeente blijven lokale partijen apart zichtbaar. Tweede Kamer heeft alleen landelijke partijen.
- Gemeentegrenzen: CBS gebiedsindelingen van het jaar van de verkiezing via PDOK (2025 bevat Hilversum en Wijdemeren apart).
- Niet op de kaart: NBSB en Caribisch Nederland (Tweede Kamer).
- Locatie van een stembureau: het midden van de postcode (PDOK Locatieserver). Zonder postcode wordt op naam gezocht.

## Data opnieuw bouwen

```powershell
# 1. EML-zip(s) downloaden van data.overheid.nl en uitpakken naar een map
# 2. Bouwen (geocodeert alleen nieuwe postcodes, cache in scripts/geocache.json)
npm run data -- gr2026 C:\pad\naar\uitgepakte\eml
npm run data -- tk2025 C:\pad\naar\uitgepakte\eml
npm run data -- tk2023 C:\pad\naar\uitgepakte\eml
```

Dit schrijft in `public/data/<verkiezing>/`: `gemeenten.geojson`, `national.json` (totalen per gemeente) en `gm/GMxxxx.json` (stembureaus per gemeente, wordt pas bij inzoomen geladen). Een nieuwe verkiezing toevoegen: regel in `ELECTIONS` in `scripts/build-data.mjs` en in `src/main.ts`.

## Ontwikkelen en hosten

```powershell
npm install
npm run dev
npm run build
```

Hosting: `docker compose up -d --build` (nginx, poort `127.0.0.1:3300`). `deploy.sh` haalt de laatste code op en bouwt opnieuw.
