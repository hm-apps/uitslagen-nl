import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import './style.css';
import type { GemeenteDetail, National, Row, View } from './types';

const LOCAL = 'Lokale partij';
const NO_DATA = '#cccccc';

interface Election {
  id: string;
  label: string;
  source: string;
  url: string;
}
const ELECTIONS: Election[] = [
  {
    id: 'gr2026',
    label: 'Gemeenteraad 2026',
    source: 'Kiesraad, voorlopige uitslag gemeenteraadsverkiezingen 2026',
    url: 'https://data.overheid.nl/dataset/verkiezingsuitslagen-gemeenteraad-2026',
  },
  {
    id: 'tk2025',
    label: 'Tweede Kamer 2025',
    source: 'Kiesraad, uitslag Tweede Kamerverkiezing 29 oktober 2025',
    url: 'https://data.overheid.nl/dataset/verkiezingsuitslag-tweede-kamer-2025',
  },
  {
    id: 'tk2023',
    label: 'Tweede Kamer 2023',
    source: 'Kiesraad, uitslag Tweede Kamerverkiezing 22 november 2023',
    url: 'https://data.overheid.nl/dataset/verkiezingsuitslag-tweede-kamer-2023',
  },
];
let election = ELECTIONS[0];
const VOLMACHT_COLOR = '#e67e22';
const DETAIL_ZOOM = 10;
const LEAVE_ZOOM = 9;
const NL_BOUNDS: L.LatLngBoundsLiteral = [[50.7, 3.2], [53.6, 7.3]];

const FIXED_COLORS: Record<string, string> = {
  'GROENLINKS / Partij van de Arbeid (PvdA)': '#C8142A',
  GROENLINKS: '#6BAA2E',
  'Partij van de Arbeid (PvdA)': '#E2312F',
  D66: '#1DB954',
  VVD: '#003082',
  CDA: '#007B5E',
  'SP (Socialistische Partij)': '#EE0000',
  'Partij voor de Dieren': '#218B3B',
  '50PLUS': '#8B008B',
  'Forum voor Democratie': '#1E3A6E',
  Volt: '#502379',
  BBB: '#8FB83B',
  DENK: '#1AB3A6',
  ChristenUnie: '#00A7EB',
  'Staatkundig Gereformeerde Partij (SGP)': '#E65100',
  'PVV (Partij voor de Vrijheid)': '#4A90D9',
  JA21: '#5C6BC0',
  'Nieuw Sociaal Contract (NSC)': '#0B6E99',
  'Nieuw Sociaal Contract': '#0B6E99',
  [LOCAL]: '#78909C',
};

const $ = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;
const nl = (n: number): string => n.toLocaleString('nl-NL');

const LOGOS: [RegExp, string][] = [
  [/^GROENLINKS \/ Partij van de Arbeid/i, 'gl-pvda.svg'],
  [/^GROENLINKS$/i, 'groenlinks.svg'],
  [/^VVD$/, 'vvd.svg'],
  [/^D66$/, 'd66.svg'],
  [/^CDA$/, 'cda.svg'],
  [/^PVV/, 'pvv.svg'],
  [/^SP \(/, 'sp.png'],
  [/^Partij voor de Dieren$/, 'pvdd.svg'],
  [/^ChristenUnie$/, 'cu.svg'],
  [/^Staatkundig Gereformeerde Partij/, 'sgp.svg'],
  [/^DENK$/, 'denk.svg'],
  [/^Volt$/, 'volt.png'],
  [/^JA21$/, 'ja21.svg'],
  [/^Forum voor Democratie$/, 'fvd.svg'],
  [/^BBB$/, 'bbb.svg'],
  [/^BIJ1$/, 'bij1.svg'],
  [/^Nieuw Sociaal Contract/, 'nsc.svg'],
  [/^FNP$/, 'fnp.svg'],
  [/^Piratenpartij/, 'pirate.png'],
  [/^(BVNL|Belang Van Nederland)/, 'bvnl.svg'],
];

function partyName(key: string): string {
  if (/^GROENLINKS \/ Partij van de Arbeid/i.test(key)) return 'GroenLinks-PvdA';
  if (/^Staatkundig Gereformeerde Partij/.test(key)) return 'SGP';
  return key.replace(/\s*\([^)]*\)\s*$/, '');
}

/** Tegel met partijlogo; zonder logo een gekleurde tegel. */
function partyBadge(key: string): string {
  const hit = LOGOS.find(([re]) => re.test(key));
  const name = key.replace(/"/g, '&quot;');
  if (!hit) return `<span class="badge badge-plain" style="--c:${colorOf(key)}" title="${name}"></span>`;
  return `<span class="badge" title="${name}"><img class="party-logo" src="logos/${hit[1]}" alt=""></span>`;
}
function colorOf(key: string): string {
  if (FIXED_COLORS[key]) return FIXED_COLORS[key];
  let h = 0;
  for (const c of key) h = (h * 31 + c.charCodeAt(0)) % 360;
  return `hsl(${h}, 55%, 45%)`;
}

function blend(value: number | null, max: number, color: string): string {
  if (value === null || !max) return NO_DATA;
  const f = Math.min(1, value / max);
  const el = document.createElement('canvas').getContext('2d')!;
  el.fillStyle = color;
  const hex = el.fillStyle as string;
  const m = /^#(..)(..)(..)$/.exec(hex);
  if (!m) return color;
  const mix = (i: number) => Math.round(255 + (parseInt(m[i], 16) - 255) * (0.12 + 0.88 * f));
  return `rgb(${mix(1)},${mix(2)},${mix(3)})`;
}

// ── Toestand ────────────────────────────────────────────────────────────────

let national: National = {};
let features: GeoJSON.Feature[] = [];
const details = new Map<string, GemeenteDetail>();
let activeCode: string | null = null;
let activeDetail: GemeenteDetail | null = null;
let selectedView: View = 'partij';
let selectedParty = '';
let hoverLocked = false;

let map: L.Map;
let gemLayer: L.GeoJSON;
let sbLayer = L.layerGroup();
const gemLayers = new Map<string, L.Path>();
const sbMarkers: { marker: L.CircleMarker; row: Row }[] = [];

function gemRow(code: string): Row | undefined {
  const r = national[code];
  return r && { name: r.n, sub: `${r.nb} stembureaus`, total: r.t, vm: r.vm, tk: r.tk, votes: r.v };
}

let partyTotals: Record<string, number> = {};

function partyOptions(): string[] {
  if (activeDetail) {
    const totals: Record<string, number> = {};
    for (const s of activeDetail.sb) activeDetail.parties.forEach((p, i) => (totals[p.k] = (totals[p.k] ?? 0) + (s.v[i] ?? 0)));
    const local = activeDetail.parties.filter(p => p.local).reduce((a, p) => a + (totals[p.k] ?? 0), 0);
    if (local) totals[LOCAL] = local;
    return Object.keys(totals).sort((a, b) => totals[b] - totals[a]);
  }
  return Object.keys(partyTotals).sort((a, b) => partyTotals[b] - partyTotals[a]);
}

function votesFor(row: Row, key: string): number {
  return row.votes[key] ?? 0;
}

function pct(row: Row, key: string): number | null {
  if (!row.total) return null;
  return +((votesFor(row, key) / row.total) * 100).toFixed(1);
}

function volmPct(row: Row): number | null {
  return row.tk ? +((row.vm / row.tk) * 100).toFixed(1) : null;
}

function ranked(row: Row): [string, number][] {
  const keys = activeDetail ? activeDetail.parties.map(p => p.k) : Object.keys(row.votes);
  return keys
    .filter(k => k in row.votes)
    .map((k): [string, number] => [k, row.votes[k]])
    .sort((a, b) => b[1] - a[1]);
}

function rankedParty(row: Row): string | null {
  const r = ranked(row);
  const e = selectedView === 'grootste' ? r[0] : r[1];
  return e && e[1] > 0 ? e[0] : null;
}

function gemRows(): Row[] {
  return Object.keys(national).map(c => gemRow(c)!);
}

function currentRows(): Row[] {
  return activeDetail ? sbMarkers.map(m => m.row) : gemRows();
}

function maxOfView(rows: Row[] = currentRows()): number {
  const vals = rows.map(r => (selectedView === 'volmachten' ? volmPct(r) : pct(r, selectedParty)) ?? 0);
  const sorted = vals.slice().sort((a, b) => a - b);
  const p95 = sorted[Math.floor(sorted.length * 0.95)] ?? 0;
  return Math.max(Math.ceil(p95), selectedView === 'volmachten' ? 10 : 5);
}

function fillFor(row: Row | undefined, max: number): string {
  if (!row) return NO_DATA;
  if (selectedView === 'volmachten') return blend(volmPct(row), max, VOLMACHT_COLOR);
  if (selectedView === 'grootste' || selectedView === 'tweede') {
    const p = rankedParty(row);
    return p ? colorOf(p) : NO_DATA;
  }
  return selectedParty ? blend(pct(row, selectedParty), max, colorOf(selectedParty)) : '#b0bec5';
}

// ── Tooltip en infopaneel ───────────────────────────────────────────────────

function highlight(row: Row): string {
  let key: string | null = null;
  let prefix = '';
  if (selectedView === 'volmachten') {
    return `<div class="party-highlight"><span class="color-dot" style="background:${VOLMACHT_COLOR}"></span>Volmachten: ${volmPct(row) ?? '–'}% (${nl(row.vm)} van ${nl(row.tk)} kiezers)</div>`;
  }
  if (selectedView === 'partij') key = selectedParty || null;
  else {
    key = rankedParty(row);
    prefix = selectedView === 'grootste' ? 'Grootste partij: ' : 'Tweede partij: ';
  }
  if (!key) return '';
  return `<div class="party-highlight">${partyBadge(key)}<span>${prefix}${partyName(key)} ${pct(row, key)}% (${nl(votesFor(row, key))} stemmen)</span></div>`;
}

function tooltip(row: Row): string {
  const head = `<strong>${row.name}</strong>${row.approx ? ' <span class="dim">(locatie bij benadering)</span>' : ''}`;
  const r = ranked(row);
  if (!r.length) return head + highlight(row);
  const key = selectedView === 'partij' ? selectedParty || null : selectedView === 'volmachten' ? null : rankedParty(row);
  let shown = r.slice(0, 10);
  const extra = key && !shown.some(([k]) => k === key) ? r.find(([k]) => k === key) : undefined;
  if (extra) shown = [...shown.slice(0, 9), extra];
  const rows = shown
    .map(([k, v]) => `<div class="tt-row${k === key ? ' tt-sel' : ''}">${partyBadge(k)}<span class="tt-name">${partyName(k)}</span><span class="tt-pct">${pct(row, k) ?? 0}%</span><span class="tt-votes">${nl(v)}</span></div>`)
    .join('');
  const vm = selectedView === 'volmachten' ? highlight(row) : '';
  return `${head}${vm}<div class="tt-list">${rows}</div>`;
}

function showInfo(row: Row | undefined): void {
  if (!row) return;
  const r = ranked(row);
  const top = Math.max(...r.map(([k]) => pct(row, k) ?? 0), 1);
  let html = `<div class="info-head"><h3>${row.name}</h3>${row.sub ? `<span class="dim">${row.sub}</span>` : ''}</div>`;
  if (row.approx) html += '<p class="hint small">Locatie bij benadering (geen postcode).</p>';
  html += `<p class="hint small total"><strong>${nl(row.total)}</strong> stemmen · <strong>${nl(row.vm)}</strong> volmachten (${volmPct(row) ?? '–'}%)</p><div class="plist">`;
  for (const [k, v] of r) {
    const p = pct(row, k) ?? 0;
    html += `<div class="prow${k === selectedParty && selectedView === 'partij' ? ' selected-party' : ''}" style="--c:${colorOf(k)};--w:${((p / top) * 100).toFixed(1)}%" title="${nl(v)} stemmen">${partyBadge(k)}<span class="pname">${partyName(k)}</span><span class="ppct">${p}%</span><span class="pvotes">${nl(v)}</span><span class="pbar"></span></div>`;
  }
  $('info-box').innerHTML = html + '</div>';
}

function resetInfo(): void {
  const row = activeCode ? gemRow(activeCode) : undefined;
  if (activeDetail && row) {
    showInfo(row);
    $('info-box').insertAdjacentHTML('beforeend', '<p class="hint small">Beweeg over een stembureau voor details.</p>');
    return;
  }
  $('info-box').innerHTML = '<p class="hint">Beweeg over een gemeente. Klik om in te zoomen op de stembureaus.</p>';
}

// ── Legenda ─────────────────────────────────────────────────────────────────

function updateLegend(): void {
  const section = $('legend-section');
  section.hidden = false;
  const grad = (title: string, color: string, max: number) =>
    `<p class="section-label">${title}</p><div class="legend-gradient" style="background:linear-gradient(to right,#ffffff,${color})"></div><div class="legend-labels"><span>0%</span><span>${max}%</span></div>`;
  if (selectedView === 'volmachten') {
    section.innerHTML = grad('Legenda – % volmachten', VOLMACHT_COLOR, Math.round(maxOfView()));
  } else if (selectedView === 'grootste' || selectedView === 'tweede') {
    const used = new Set<string>();
    for (const r of currentRows()) {
      const p = rankedParty(r);
      if (p) used.add(p);
    }
    const order = partyOptions().filter(p => used.has(p));
    const rows = order
      .map(p => `<div class="legend-swatch-row">${partyBadge(p)}<span>${partyName(p)}</span></div>`)
      .join('');
    section.innerHTML = `<p class="section-label">Legenda – ${selectedView === 'grootste' ? 'grootste' : 'tweede'} partij</p><div class="legend-swatches">${rows}</div>`;
  } else if (selectedParty) {
    section.innerHTML = grad(`Legenda – ${selectedParty}`, colorOf(selectedParty), Math.round(maxOfView()));
  } else section.hidden = true;
}

// ── Kaart ───────────────────────────────────────────────────────────────────

function radiusFor(zoom: number): number {
  return Math.max(5, Math.min(15, (zoom - 8) * 1.7 + 3));
}

function restyle(): void {
  const gemMax = maxOfView(gemRows());
  const max = maxOfView();
  gemLayers.forEach((layer, code) => {
    const isActive = code === activeCode;
    layer.setStyle({
      fillColor: fillFor(gemRow(code), gemMax),
      fillOpacity: isActive ? 0.04 : activeDetail ? 0.3 : 0.8,
      weight: isActive ? 3 : 0.8,
      color: isActive ? '#142032' : '#ffffff',
    });
    (layer as L.Path).getElement()?.classList.toggle('active-gem', isActive);
  });
  for (const { marker, row } of sbMarkers) {
    marker.setStyle({ fillColor: fillFor(row, max) });
    marker.setTooltipContent(tooltip(row));
  }
  updateLegend();
}

function updateGemTooltips(): void {
  gemLayers.forEach((layer, code) => {
    const row = gemRow(code);
    if (row) layer.setTooltipContent(tooltip(row));
  });
}

async function fetchJson<T>(url: string): Promise<T> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return r.json() as Promise<T>;
}

function fillPartySelect(): void {
  const select = $<HTMLSelectElement>('party-select');
  const options = partyOptions();
  if (!options.includes(selectedParty)) selectedParty = options.find(o => o !== LOCAL) ?? options[0] ?? '';
  select.innerHTML = options.map(p => `<option value="${p.replace(/"/g, '&quot;')}">${p}</option>`).join('');
  select.value = selectedParty;
}

function clearDetail(): void {
  sbLayer.clearLayers();
  sbMarkers.length = 0;
  activeCode = null;
  activeDetail = null;
}

async function activate(code: string): Promise<void> {
  if (code === activeCode || !national[code]) return;
  let detail = details.get(code);
  if (!detail) {
    try {
      detail = await fetchJson<GemeenteDetail>(`data/${election.id}/gm/${code}.json`);
    } catch (e) {
      showError(e);
      return;
    }
    details.set(code, detail);
  }
  clearDetail();
  hoverLocked = false;
  activeCode = code;
  activeDetail = detail;
  for (const s of detail.sb) {
    const row: Row = {
      name: s.n,
      sub: s.pc ?? undefined,
      total: s.t,
      vm: s.vm,
      tk: s.tk,
      votes: { [LOCAL]: 0 },
      approx: !!s.approx,
    };
    detail.parties.forEach((p, i) => {
      row.votes[p.k] = (row.votes[p.k] ?? 0) + (s.v[i] ?? 0);
      if (p.local) row.votes[LOCAL] += s.v[i] ?? 0;
    });
    const marker = L.circleMarker([s.la, s.lo], {
      radius: radiusFor(map.getZoom()),
      weight: s.approx ? 2 : 1.5,
      color: s.approx ? '#000000' : '#ffffff',
      dashArray: s.approx ? '3 3' : undefined,
      fillOpacity: 0.92,
    });
    marker.bindTooltip(tooltip(row), { sticky: true, direction: 'top', offset: [0, -8] });
    marker.on('mouseover', () => !hoverLocked && showInfo(row));
    marker.on('mouseout', () => !hoverLocked && resetInfo());
    marker.on('click', () => {
      hoverLocked = true;
      showInfo(row);
    });
    marker.addTo(sbLayer);
    sbMarkers.push({ marker, row });
  }
  $<HTMLSelectElement>('gm-select').value = code;
  $('back-btn').hidden = false;
  fillPartySelect();
  restyle();
  resetInfo();
  syncHash();
}

function deactivate(): void {
  if (!activeCode) return;
  clearDetail();
  hoverLocked = false;
  $<HTMLSelectElement>('gm-select').value = '';
  $('back-btn').hidden = true;
  fillPartySelect();
  restyle();
  resetInfo();
  syncHash();
}

function featureAt(latlng: L.LatLng): string | null {
  for (const [code, layer] of gemLayers) {
    const b = (layer as L.Polygon).getBounds();
    if (!b.contains(latlng)) continue;
    const f = (layer as unknown as { feature: GeoJSON.Feature }).feature;
    const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : (f.geometry as GeoJSON.MultiPolygon).coordinates;
    for (const poly of polys) {
      if (inRing(latlng, poly[0]) && !poly.slice(1).some(h => inRing(latlng, h))) return code;
    }
  }
  return null;
}

function inRing(p: L.LatLng, ring: number[][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > p.lat !== yj > p.lat && p.lng < ((xj - xi) * (p.lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function onMoveEnd(): void {
  const z = map.getZoom();
  for (const { marker } of sbMarkers) marker.setRadius(radiusFor(z));
  if (z >= DETAIL_ZOOM) {
    const code = featureAt(map.getCenter());
    if (code && code !== activeCode) void activate(code);
  } else if (z < LEAVE_ZOOM) deactivate();
}

function zoomTo(code: string): void {
  const layer = gemLayers.get(code);
  if (!layer) return;
  map.fitBounds((layer as L.Polygon).getBounds(), { padding: [30, 30], maxZoom: 13 });
  void activate(code);
}

function syncHash(): void {
  const p = new URLSearchParams();
  if (election !== ELECTIONS[0]) p.set('e', election.id);
  if (selectedView !== 'partij') p.set('v', selectedView);
  if (selectedParty && selectedView === 'partij') p.set('p', selectedParty);
  if (activeCode) p.set('g', activeCode);
  const h = p.toString();
  history.replaceState(null, '', h ? `#${h}` : location.pathname + location.search);
}

function showError(err: unknown): void {
  $('error-msg').hidden = false;
  $('error-text').textContent = `Laden mislukt: ${err instanceof Error ? err.message : String(err)}`;
}

function setupPanel(): void {
  const panel = $('panel');
  const handle = $('panel-handle');
  handle.addEventListener('click', () => {
    const open = panel.classList.toggle('open');
    handle.setAttribute('aria-expanded', String(open));
    setTimeout(() => map.invalidateSize(), 250);
  });
}

async function init(): Promise<void> {
  const params = new URLSearchParams(location.hash.slice(1));
  election = ELECTIONS.find(e => e.id === params.get('e')) ?? ELECTIONS[0];
  document.title = `Verkiezingsuitslagen Nederland · ${election.label}`;
  $('subtitle').textContent = election.label;
  $('credits-text').innerHTML = `Bron: <a href="${election.url}" target="_blank" rel="noopener">${election.source}</a> (data.overheid.nl, CC-0). Grenzen: CBS/PDOK. Kaart: © OpenStreetMap. Partijlogo's: Wikimedia Commons (publiek domein/CC0; Volt-logo CC BY 4.0). Stembureaus staan op het midden van hun postcode.`;
  const electionSelect = $<HTMLSelectElement>('election-select');
  electionSelect.innerHTML = ELECTIONS.map(e => `<option value="${e.id}">${e.label}</option>`).join('');
  electionSelect.value = election.id;
  electionSelect.addEventListener('change', () => {
    const next = new URLSearchParams();
    if (electionSelect.value !== ELECTIONS[0].id) next.set('e', electionSelect.value);
    if (selectedView !== 'partij') next.set('v', selectedView);
    location.hash = next.toString();
    location.reload();
  });
  const v = params.get('v');
  if (v === 'volmachten' || v === 'grootste' || v === 'tweede') selectedView = v;
  selectedParty = params.get('p') ?? '';
  const startGm = params.get('g');

  map = L.map('map', { zoomControl: true, minZoom: 6, maxZoom: 18 }).fitBounds(NL_BOUNDS);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>-bijdragers',
  }).addTo(map);
  sbLayer.addTo(map);
  setupPanel();

  try {
    const [nat, geo] = await Promise.all([
      fetchJson<National>(`data/${election.id}/national.json`),
      fetchJson<GeoJSON.FeatureCollection>(`data/${election.id}/gemeenten.geojson`),
    ]);
    national = nat;
    features = geo.features;
  } catch (e) {
    showError(e);
    $('loading-msg').hidden = true;
    return;
  }

  partyTotals = {};
  for (const r of Object.values(national)) for (const [k, n] of Object.entries(r.v)) partyTotals[k] = (partyTotals[k] ?? 0) + n;

  gemLayer = L.geoJSON({ type: 'FeatureCollection', features } as GeoJSON.FeatureCollection, {
    onEachFeature: (f, layer) => {
      const code = f.properties?.code as string;
      gemLayers.set(code, layer as L.Path);
      const row = gemRow(code);
      layer.bindTooltip(row ? tooltip(row) : `<strong>${f.properties?.naam}</strong><br>Geen data`, { sticky: true });
      layer.on('mouseover', () => !activeDetail && !hoverLocked && showInfo(gemRow(code)));
      layer.on('click', () => {
        if (code === activeCode) return;
        hoverLocked = false;
        showInfo(gemRow(code));
        zoomTo(code);
      });
    },
  }).addTo(map);
  gemLayer.bringToBack();
  sbLayer.addTo(map);

  // gemeentekeuze
  const gmSelect = $<HTMLSelectElement>('gm-select');
  gmSelect.innerHTML =
    '<option value="">Heel Nederland</option>' +
    Object.entries(national)
      .sort((a, b) => a[1].n.localeCompare(b[1].n, 'nl'))
      .map(([c, r]) => `<option value="${c}">${r.n}</option>`)
      .join('');
  gmSelect.addEventListener('change', () => {
    if (gmSelect.value) zoomTo(gmSelect.value);
    else backToNl();
  });
  $('back-btn').addEventListener('click', backToNl);

  const viewSelect = $<HTMLSelectElement>('view-select');
  viewSelect.value = selectedView;
  $('party-section').hidden = selectedView !== 'partij';
  viewSelect.addEventListener('change', () => {
    selectedView = viewSelect.value as View;
    $('party-section').hidden = selectedView !== 'partij';
    restyle();
    updateGemTooltips();
    syncHash();
  });
  $<HTMLSelectElement>('party-select').addEventListener('change', e => {
    selectedParty = (e.target as HTMLSelectElement).value;
    restyle();
    updateGemTooltips();
    syncHash();
  });

  fillPartySelect();
  restyle();
  updateGemTooltips();
  resetInfo();
  $('loading-msg').hidden = true;

  map.on('moveend', onMoveEnd);
  map.on('click', e => {
    if (e.originalEvent.target === map.getContainer()) {
      hoverLocked = false;
      resetInfo();
    }
  });
  if (startGm && national[startGm]) zoomTo(startGm);
}

function backToNl(): void {
  hoverLocked = false;
  map.fitBounds(NL_BOUNDS);
  deactivate();
}

document.addEventListener('DOMContentLoaded', init);

