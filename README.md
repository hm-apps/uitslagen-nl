# Verkiezingsuitslagen Nederland

Kaart van de gemeenteraadsverkiezingen 2026 voor heel Nederland. Start met de OpenStreetMap-kaart en de uitslag per gemeente. Zoom in of klik op een gemeente om de stembureaus te zien.

- **Weergaven:** partijscore (% per partij), % volmachten, grootste partij, tweede partij.
- **Deelbare URL:** `#v=grootste&p=VVD&g=GM0855` (weergave, partij, gemeente).
- **Stack:** Vite, TypeScript, Leaflet. Alles is statisch, er is geen backend.

## Bron

Open data van de Kiesraad (CC-0), voorlopige uitslag: <https://data.overheid.nl/dataset/verkiezingsuitslagen-gemeenteraad-2026>

- De EML-zip (`Telling_GR2026_<gemeente>.eml.xml`) bevat de stemmen per stembureau. De CSV bevat dat niet.
- `PartijKlassificatie_GR2026.csv` koppelt partijnamen aan landelijke partijen. Alle overige partijen tellen als "Lokale partij". In het detail van een gemeente blijven lokale partijen apart zichtbaar.
- Gemeentegrenzen: CBS gebiedsindelingen 2026 via PDOK.
- Locatie van een stembureau: het midden van de postcode (PDOK Locatieserver). Zonder postcode wordt op naam gezocht. Zulke punten staan op de kaart met een stippellijn.

## Data opnieuw bouwen

```powershell
# 1. EML-zip downloaden van data.overheid.nl en uitpakken naar een map
# 2. Bouwen (geocodeert alleen nieuwe postcodes, cache in scripts/geocache.json)
npm run data -- C:\pad\naar\uitgepakte\eml
```

Dit schrijft `public/data/gemeenten.geojson`, `public/data/national.json` (totalen per gemeente) en `public/data/gm/GMxxxx.json` (stembureaus per gemeente, wordt pas bij inzoomen geladen).

## Ontwikkelen en hosten

```powershell
npm install
npm run dev
npm run build
```

Hosting: `docker compose up -d --build` (nginx, poort `127.0.0.1:3300`). `deploy.sh` haalt de laatste code op en bouwt opnieuw.
