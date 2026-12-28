export type View = 'partij' | 'volmachten' | 'grootste' | 'tweede' | 'verschil';

/** Landelijk bestand: totalen per gemeente. */
export interface NationalRow {
  n: string;
  nb: number;
  t: number;
  vm: number;
  tk: number;
  v: Record<string, number>;
}
export type National = Record<string, NationalRow>;

export interface Stembureau {
  id: string;
  n: string;
  pc: string | null;
  la: number;
  lo: number;
  approx?: 1;
  v: number[];
  t: number;
  vm: number;
  tk: number;
}

export interface GemeenteDetail {
  code: string;
  naam: string;
  parties: { k: string; local: boolean }[];
  sb: Stembureau[];
}

/** Uniforme rij voor een gemeente of een stembureau. */
export interface Row {
  name: string;
  sub?: string;
  total: number;
  vm: number;
  tk: number;
  votes: Record<string, number>;
  approx?: boolean;
  /** Vergelijkbare rij uit de vorige verkiezing (partijnamen al omgezet). */
  prev?: Row;
}
