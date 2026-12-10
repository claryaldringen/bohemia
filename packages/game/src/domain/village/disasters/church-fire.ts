// Vyplenění a požár kostela ve vsi (groups.md – Rozhodnutí Martina 34 a 55–56; plán
// 2026-12-10-church-attack – Rozhodnutí plánu 2, 8 a 9, Otázky 1 a 5 – návrh Clauda 10. 12. 2026).
// Ves vidí jen události schránky: `church-plunder` (výprava odnesla svíčky a víno – ves o ně přijde)
// a `church-fire` (zapálila šindelovou střechu). Střecha se zřítí vždy (hašení chrání jen domy),
// svíčky a víno kostela (`churchStock`) shoří s ní – vypleněný kostel jen s tím, co v něm zůstalo.
// Oheň přeskočí na domy podle vzdálenosti od obrysu kostela jako z hořícího domu (`spreadFrom`);
// zasažené domy hoří týž den jako zapálené nepřítelem (`igniteDwelling` → `fireDay` – další šíření,
// hašení a zásoby domu jako dnes). Zdi stojí a kněz zůstává, ale kostel bez střechy neslouží
// (`churchServes`). Náhodný požár kostel nebere.
import { deriveSeed } from '../../landscape/random';
import { churchFootprintWorld } from '../buildings/church-geometry';
import { churchRoofed } from '../buildings/church-roof';
import { churchStock, type ChurchStock } from '../core/church-stores';
import type { Point } from '../placement/polygon';
import type { ChronicleEvent, VillageState } from '../types';
import { igniteDwelling, spreadFrom } from './fire';

/** Kostel `churchId` vyplenila výprava `journeyId`: odnesla svíčky `waxKg` a víno `wineL`. */
export interface ChurchPlunder {
  journeyId: string;
  churchId: number;
  waxKg: number;
  wineL: number;
}

/** Technická mez, ne pravidlo: šum plovoucí čárky – „nic“ se do kroniky nepíše. */
const EPS = 1e-9;

/** Kolik ubude: chtěné, nejvýš co ves má, nikdy záporně. */
function clampTake(want: number, have: number): number {
  return Math.min(Math.max(0, want), Math.max(0, have));
}

/** Ubere vosk a víno ze zásob vsi (nejvýš co ves má); vrátí, co opravdu ubylo. Mutuje stav. */
function takeChurchStock(state: VillageState, want: ChurchStock): ChurchStock {
  const waxKg = clampTake(want.waxKg, state.wares?.waxKg ?? 0);
  const wineL = clampTake(want.wineL, state.wineL ?? 0);
  if (waxKg > 0) state.wares!.waxKg -= waxKg;
  if (wineL > 0) state.wineL = (state.wineL ?? 0) - wineL;
  return { waxKg, wineL };
}

/**
 * Výprava vynesla z kostela svíčky a víno (`church-plunder`): ubude ze zásob vsi, nejvýš co ves
 * má. Vrací zápis do kroniky „Nepřítel vyplenil kostel.“ s tím, co opravdu ubylo (nic – žádný).
 * Mutuje stav.
 */
export function applyChurchPlunder(
  state: VillageState,
  day: number,
  body: ChurchPlunder,
): ChronicleEvent[] {
  const taken = takeChurchStock(state, body);
  if (!(taken.waxKg > EPS) && !(taken.wineL > EPS)) return [];
  return [{ day, kind: 'church-plundered', churchId: body.churchId, ...taken }];
}

/**
 * Zapálení kostela `churchId` nepřítelem (`church-fire` na začátku dne `day`): střecha shoří
 * a zřítí se (`Church.roofBurnedDay`), svíčky a víno kostela (`churchStock`; s `left` – kostel
 * napřed vyplenili – jen to, co v něm zůstalo) ubudou ze zásob vsi a oheň přeskočí na domy
 * (`spreadFrom` – zasažené domy hoří týž den jako zapálené nepřítelem). Kostel, který nestojí
 * nebo už vyhořel, nehoří – idempotentní pro týž den a kostel. Vrací zápis do kroniky „Nepřítel
 * zapálil kostel.“. Mutuje stav.
 */
export function igniteChurch(
  state: VillageState,
  day: number,
  churchId: number,
  left?: ChurchStock,
): ChronicleEvent[] {
  const church = state.churches?.find((c) => c.id === churchId);
  if (church === undefined || !churchRoofed(church)) return [];
  // co shoří, se počítá před zřícením střechy (vyhořelý kostel nedrží nic)
  const lost = takeChurchStock(state, left ?? churchStock(state, day, churchId));
  state.churches = state.churches!.map((c) =>
    c.id === churchId ? { ...c, roofBurnedDay: day } : c,
  );
  const outline = churchFootprintWorld(church.type, church.dims, church.position).map((part) =>
    part.map((p): Point => [p.x, p.z]),
  );
  const seed = deriveSeed(state.seed, `church-fire:${churchId}`);
  for (const id of spreadFrom(state, day, outline, seed)) igniteDwelling(state, day, id);
  return [
    {
      day,
      kind: 'church-burned',
      churchId,
      ...(lost.waxKg > EPS ? { lostWaxKg: lost.waxKg } : {}),
      ...(lost.wineL > EPS ? { lostWineL: lost.wineL } : {}),
    },
  ];
}
