// Bouwt de kaartdata uit de open data van de Kiesraad (EML-zip, CC-0):
// gemeenteraad 2026: https://data.overheid.nl/dataset/verkiezingsuitslagen-gemeenteraad-2026
// Tweede Kamer 2025: https://data.overheid.nl/dataset/verkiezingsuitslag-tweede-kamer-2025
// Tweede Kamer 2023: https://data.overheid.nl/dataset/verkiezingsuitslag-tweede-kamer-2023
//
// Gebruik: node scripts/build-data.mjs <gr2026|tk2025|tk2023> <map-met-uitgepakte-EML-zips>
// Postcodes worden eenmalig geocodeerd via PDOK (resultaat in scripts/geocache.json).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ELECTIONS = {
  gr2026: { filePattern: /Telling_GR2026_.*\.eml\.xml$/, boundaryYear: 2026, classFile: path.join(root, 'scripts', 'PartijKlassificatie_GR2026.csv') },
  tk2025: { filePattern: /Telling_TK2025_gemeente_.*\.eml\.xml$/, boundaryYear: 2025, classFile: null },
  tk2023: { filePattern: /Telling_TK2023_gemeente_.*\.eml\.xml$/, boundaryYear: 2023, classFile: null },
};
const electionId = process.argv[2];
const srcDir = process.argv[3];
const election = ELECTIONS[electionId];
if (!election || !srcDir) {
  console.error(`Gebruik: node scripts/build-data.mjs <${Object.keys(ELECTIONS).join('|')}> <map-met-EML>`);
  process.exit(1);
}
const out = path.join(root, 'public', 'data', electionId);
fs.mkdirSync(path.join(out, 'gm'), { recursive: true });
const cachePath = path.join(root, 'scripts', 'geocache.json');
const cache = fs.existsSync(cachePath) ? JSON.parse(fs.readFileSync(cachePath, 'utf8')) : {};

const LOCAL = 'Lokale partij';
const unesc = (s) =>
  s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'");

// partijnaam -> classificatie
const classOf = new Map();
for (const line of election.classFile ? fs.readFileSync(election.classFile, 'utf8').split(/\r?\n/).slice(1) : []) {
  const i = line.lastIndexOf(';');
  if (i >= 0) classOf.set(line.slice(0, i).trim(), line.slice(i + 1).trim());
}

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]);
}
const files = walk(srcDir).filter((f) => election.filePattern.test(f));
console.log(`${files.length} tellingsbestanden`);

const gemeenten = [];
const unmapped = new Set();
const postcodes = new Set();

for (const file of files) {
  const xml = fs.readFileSync(file, 'utf8').replace(/>\s+</g, '><');
  const am = /<AuthorityIdentifier Id="(\d+)">([^<]*)</.exec(xml);
  const code = 'GM' + am[1];
  const naam = unesc(am[2]);
  const blocks = xml.split('<ReportingUnitVotes>').slice(1).map((b) => b.split('</ReportingUnitVotes>')[0]);
  const parties = []; // { n, k, local }
  const sb = [];
  for (const b of blocks) {
    const idm = /<ReportingUnitIdentifier Id="([^"]*)">([^<]*)</.exec(b);
    const label = unesc(idm[2]);
    const pcm = /\(postcode:\s*(\d{4}\s?[A-Za-z]{2})\)/.exec(label);
    const pc = pcm ? pcm[1].replace(/\s/g, '').toUpperCase() : null;
    const n = label.replace(/^(Stembureau\s+)+/i, '').replace(/\s*\(postcode:[^)]*\)\s*$/i, '').trim();
    if (pc) postcodes.add(pc);
    const v = [];
    const re = /<Selection><AffiliationIdentifier Id="(\d+)"><RegisteredName>([^<]*)<\/RegisteredName><\/AffiliationIdentifier><ValidVotes>(\d+)<\/ValidVotes>/g;
    let m;
    let idx = 0;
    while ((m = re.exec(b))) {
      const pname = unesc(m[2]).trim() || `Lijst ${m[1]}`;
      if (sb.length === 0) {
        let cls = election.classFile ? classOf.get(pname) : pname;
        if (cls === undefined) { unmapped.add(`${naam}: ${pname}`); cls = LOCAL; }
        const local = cls === LOCAL;
        parties.push({ n: pname, k: local ? pname : cls, local });
      }
      v[idx++] = Number(m[3]);
    }
    const unc = (r) => Number(new RegExp(`<UncountedVotes ReasonCode="${r}">(\\d+)<`).exec(b)?.[1] ?? 0);
    sb.push({ id: idm[1], n, pc, v, t: v.reduce((a, c) => a + c, 0), vm: unc('geldige volmachtbewijzen'), tk: unc('toegelaten kiezers') });
  }
  gemeenten.push({ code, naam, parties, sb });
}

// --- geocoderen ---
async function lookup(url) {
  for (let a = 0; a < 4; a++) {
    try {
      const r = await fetch(url);
      if (r.ok) return await r.json();
    } catch { /* retry */ }
    await new Promise((r) => setTimeout(r, 500 * (a + 1)));
  }
  return null;
}
const point = (s) => {
  const m = /POINT\(([-\d.]+) ([-\d.]+)\)/.exec(s ?? '');
  return m ? [Number(Number(m[2]).toFixed(5)), Number(Number(m[1]).toFixed(5))] : null;
};
const todo = [...postcodes].filter((p) => !(p in cache));
console.log(`${postcodes.size} postcodes, ${todo.length} te geocoderen`);
let done = 0;
async function worker() {
  while (todo.length) {
    const pc = todo.pop();
    const j = await lookup(`https://api.pdok.nl/bzk/locatieserver/search/v3_1/free?q=postcode:${pc}&fq=type:postcode&rows=1&fl=centroide_ll`);
    cache[pc] = point(j?.response?.docs?.[0]?.centroide_ll);
    if (++done % 500 === 0) { console.log(done); fs.writeFileSync(cachePath, JSON.stringify(cache)); }
  }
}
await Promise.all(Array.from({ length: 10 }, worker));
fs.writeFileSync(cachePath, JSON.stringify(cache));

// stembureaus zonder (bruikbare) postcode: zoek op naam binnen de gemeente
const byName = {};
for (const g of gemeenten) for (const s of g.sb) if (!s.pc || !cache[s.pc]) byName[`${s.n}, ${g.naam}`] = 1;
for (const q of Object.keys(byName)) {
  if (q in cache) continue;
  const j = await lookup(`https://api.pdok.nl/bzk/locatieserver/search/v3_1/free?q=${encodeURIComponent(q)}&rows=1&fl=centroide_ll,score`);
  cache[q] = point(j?.response?.docs?.[0]?.centroide_ll);
}
fs.writeFileSync(cachePath, JSON.stringify(cache));

// --- grenzen ---
const gmFile = path.join(root, 'scripts', `gemeenten-raw-${election.boundaryYear}.json`);
if (!fs.existsSync(gmFile)) {
  const u = `https://service.pdok.nl/cbs/gebiedsindelingen/${election.boundaryYear}/wfs/v1_0?request=GetFeature&service=WFS&version=2.0.0&typeName=gebiedsindelingen:gemeente_gegeneraliseerd&outputFormat=application/json&srsName=EPSG:4326&count=1000`;
  fs.writeFileSync(gmFile, JSON.stringify(await (await fetch(u)).json()));
}
const raw = JSON.parse(fs.readFileSync(gmFile, 'utf8'));
const round = (c) => (typeof c[0] === 'number' ? [Number(c[0].toFixed(4)), Number(c[1].toFixed(4))] : c.map(round));
const centroid = {};
const features = raw.features.map((f) => {
  const g = { type: f.geometry.type, coordinates: round(f.geometry.coordinates) };
  const pts = JSON.stringify(g.coordinates).match(/-?\d+\.\d+,-?\d+\.\d+/g).map((s) => s.split(',').map(Number));
  const lons = pts.map((p) => p[0]), lats = pts.map((p) => p[1]);
  centroid[f.properties.statcode] = [(Math.min(...lats) + Math.max(...lats)) / 2, (Math.min(...lons) + Math.max(...lons)) / 2];
  return { type: 'Feature', properties: { code: f.properties.statcode, naam: f.properties.statnaam }, geometry: g };
});
fs.writeFileSync(path.join(out, 'gemeenten.geojson'), JSON.stringify({ type: 'FeatureCollection', features }));

// --- uitvoer ---
const national = {};
let missing = 0, approx = 0;
for (const g of gemeenten) {
  const sbOut = g.sb.map((s) => {
    let pos = (s.pc ? cache[s.pc] : null) ?? cache[`${s.n}, ${g.naam}`] ?? null;
    let a = 0;
    if (!pos) { pos = centroid[g.code] ?? [52.1, 5.3]; a = 1; approx++; }
    if (!s.pc) missing++;
    return { id: s.id, n: s.n, pc: s.pc, la: pos[0], lo: pos[1], ...(a ? { approx: 1 } : {}), v: s.v, t: s.t, vm: s.vm, tk: s.tk };
  });
  fs.writeFileSync(path.join(out, 'gm', `${g.code}.json`),
    JSON.stringify({ code: g.code, naam: g.naam, parties: g.parties.map(({ k, local }) => ({ k, local })), sb: sbOut }));
  const votes = {};
  g.sb.forEach((s) => s.v.forEach((x, i) => {
    const k = g.parties[i].local ? LOCAL : g.parties[i].k;
    votes[k] = (votes[k] ?? 0) + x;
  }));
  national[g.code] = {
    n: g.naam, nb: g.sb.length, t: g.sb.reduce((a, s) => a + s.t, 0),
    vm: g.sb.reduce((a, s) => a + s.vm, 0), tk: g.sb.reduce((a, s) => a + s.tk, 0), v: votes,
  };
}
fs.writeFileSync(path.join(out, 'national.json'), JSON.stringify(national));
console.log(`klaar: ${gemeenten.length} gemeenten, ${gemeenten.reduce((a, g) => a + g.sb.length, 0)} stembureaus`);
console.log(`zonder postcode: ${missing}, bij benadering geplaatst: ${approx}, onbekende partijen: ${unmapped.size}`);
if (unmapped.size) console.log([...unmapped].slice(0, 15).join('\n'));

