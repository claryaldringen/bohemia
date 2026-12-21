// Stavba vsi zničená útokem (plán 2026-12-10-wooden-fire – Úloha 2; groups.md – Útok na dřevěné
// stavby, Rozhodnutí plánu 3, 8 a 10 – návrh Clauda 10. 12. 2026; Martin 10. 12. 2026: „Když dá
// hráč útok na palisádu, tak to znamená jen útok na určitý úsek.“). Ves vidí jen událost schránky
// `structure-destroyed`: ohrada zmizí (voli a koně zůstanou bez ohrady, stáda se nemění) a oheň
// přeskočí na blízké domy jako z hořícího domu (`spreadFrom`); u úseku a brány je to jen zápis
// do kroniky – průlomy, ohořelé průlomy a vypálenou bránu s věží zapíše `fortification-breach`
// z konce boje (`applyFortificationBreach`). Modla a svatyně (Úloha 10; Martin 10. 12. 2026:
// „Podetnout“) zmizí jako po pádu (`fallSacred` – zbytek `sacredRuins`, štěstí přestane), bez ohně.
import { deriveSeed } from '../../landscape/random';
import { CELL_SIZE_M } from '../../landscape/types';
import { sectionOf } from '../fortification/sections';
import { gateStands } from '../fortification/gates';
import { segmentIsGap } from '../fortification/defense';
import { segmentIsOpen, segmentWall } from '../fortification/life';
import { villageFortifications } from '../fortification/state/fortifications';
import type { Fortification } from '../fortification/types';
import { releaseAnimals } from '../buildings/structure-use';
import { fallSacred, removePen } from '../buildings/abandonment';
import { builtPenSquares } from '../livestock/pens';
import { villagePens } from '../livestock/oxen';
import type { Point } from '../placement/polygon';
import { rotatedSquareCorners } from '../placement/square-grid';
import type { AttackedStructureRef, ChronicleEvent, VillageState, WallKind } from '../types';
import { igniteDwelling, spreadFrom } from './fire';

type Standing = 'ok' | 'gone' | 'breached' | 'rampart';

/** Opevnění `fortificationId`, nebo undefined. */
function fortOf(state: VillageState, fortificationId: number): Fortification | undefined {
  return villageFortifications(state).find((f) => f.id === fortificationId);
}

/**
 * Díly úseku, ve kterém leží `segment`, bez dílu s branou (brána je vlastní cíl). Úsek před první
 * branou otevřené čáry bez vlastního dílu (`FORT_LEAD_SECTION` – brána v dílu 0) žádné díly nemá:
 * jeho kus hradby patří dílu s branou jako u obvodu – nestojí v něm nic k prolomení ani zapálení.
 */
function sectionParts(fort: Fortification, segment: number): number[] {
  const section = sectionOf(fort, segment);
  if (!section) return [];
  return section.segments.filter((i) => i !== section.gateSegment);
}

/** Stojí na dílu dostavěná hradba (ne průlom, zbořený díl, shnilá hradba ani holý val)? */
function wallStands(fort: Fortification, index: number, day: number): boolean {
  const seg = fort.segments[index];
  if (!seg || segmentIsGap(fort, seg, day)) return false;
  const wall = segmentWall(fort, seg);
  return wall !== null && wall.builtDay !== null;
}

/**
 * Stojící díly úseku k prolomení – díly úseku mezi branami bez dílu s branou (obvod bez brány
 * všechny; Rozhodnutí plánu 3). Prolomený, zbořený, shnilý, nedostavěný díl a holý val se
 * nepočítá. Neúsek (brána, ohrada…) žádné. Stav nemění.
 */
export function sectionSegments(
  state: VillageState,
  day: number,
  ref: AttackedStructureRef,
): number[] {
  if (ref.structure !== 'section') return [];
  const fort = fortOf(state, ref.fortificationId);
  if (!fort) return [];
  return sectionParts(fort, ref.segment).filter((i) => wallStands(fort, i, day));
}

/** Stav brány: stojí, nestojí (nebyla, zbořená), nebo je její díl prolomený či zbořený. */
function gateStanding(fort: Fortification, segment: number): Standing {
  const gate = fort.gates.find((g) => g.segment === segment);
  const seg = fort.segments[segment];
  if (!gate || !seg || !gateStands(gate)) return 'gone';
  return segmentIsOpen(seg) ? 'breached' : 'ok';
}

/** Stav úseku: celý, bez stojícího dílu (prolomený), jen val, nebo žádný (nedostavěný). */
function sectionStanding(fort: Fortification, segment: number, day: number): Standing {
  const parts = sectionParts(fort, segment);
  if (parts.some((i) => wallStands(fort, i, day))) return 'ok';
  const segs = parts.flatMap((i) => (fort.segments[i] ? [fort.segments[i]!] : []));
  const built = segs.filter((s) => s.builtDay !== null || s.topBuiltDay != null);
  if (built.length === 0) return 'gone';
  if (built.some((s) => segmentIsGap(fort, s, day))) return 'breached';
  return 'rampart';
}

/**
 * Stojí stavba? `ok`; `gone` (nestojí, staví se); `breached` (úsek bez stojícího dílu, brána
 * v prolomeném či zbořeném dílu); `rampart` (úsek jen val). Stav nemění.
 */
export function structureStands(
  state: VillageState,
  day: number,
  ref: AttackedStructureRef,
): Standing {
  switch (ref.structure) {
    case 'section': {
      const fort = fortOf(state, ref.fortificationId);
      return fort ? sectionStanding(fort, ref.segment, day) : 'gone';
    }
    case 'gate': {
      const fort = fortOf(state, ref.fortificationId);
      return fort ? gateStanding(fort, ref.segment) : 'gone';
    }
    case 'pen':
      return villagePens(state).some((p) => p.id === ref.id && p.builtDay !== null) ? 'ok' : 'gone';
    case 'idol':
    case 'shrine':
      return (state.sacredBuildings ?? []).some((b) => b.id === ref.id && b.kind === ref.structure)
        ? 'ok'
        : 'gone';
  }
}

/** Druh hradby úseku (z prvního dílu, který ji má – i prolomeného); bez hradby palisáda. */
function sectionWallKind(fort: Fortification, segment: number): WallKind {
  for (const i of sectionParts(fort, segment)) {
    const wall = fort.segments[i] ? segmentWall(fort, fort.segments[i]!) : null;
    if (wall) return wall.kind;
  }
  return 'palisade';
}

/** Zápis kroniky o úseku či bráně; týž den a stavba podruhé nic (`fortificationId`, `id`). */
function fortificationEvent(
  state: VillageState,
  day: number,
  ref: Extract<AttackedStructureRef, { structure: 'section' | 'gate' }>,
  burned: boolean,
): ChronicleEvent[] {
  const fort = fortOf(state, ref.fortificationId);
  if (!fort) return [];
  const structure = ref.structure === 'gate' ? 'gate' : sectionWallKind(fort, ref.segment);
  const done = state.chronicle.some(
    (e) =>
      e.kind === 'structure-destroyed' &&
      e.day === day &&
      e.structure === structure &&
      e.id === ref.segment &&
      e.fortificationId === ref.fortificationId,
  );
  if (done) return [];
  return [
    {
      day,
      kind: 'structure-destroyed',
      structure,
      id: ref.segment,
      fortificationId: ref.fortificationId,
      ...(burned ? { burned: true as const } : {}),
    },
  ];
}

/** Zbytek dvou událostí téhož dne a stavby v jedné dávce schránky (druhá výprava) – jedna. */
export function mergeStructureDestroyed(events: readonly ChronicleEvent[]): ChronicleEvent[] {
  const seen = new Set<string>();
  return events.filter((e) => {
    if (e.kind !== 'structure-destroyed') return true;
    const key = `${e.day}:${e.structure}:${e.fortificationId ?? ''}:${e.id}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Obrys hotových čtverců ohrady (15 × 15 m, natočené mřížkou ohrady) pro přeskok ohně. */
export function penOutline(
  pen: Parameters<typeof builtPenSquares>[0] & { grid?: { rotation: number } },
): Point[][] {
  const rotation = pen.grid?.rotation ?? 0;
  return builtPenSquares(pen).map((s) => rotatedSquareCorners(s.x, s.z, CELL_SIZE_M, rotation));
}

/**
 * Stavba `ref` zničena útokem (`structure-destroyed` na začátku dne `day`; mutuje stav).
 * Ohrada zmizí i s rozestavěným rozšířením a rádlem, voli a koně jsou bez ohrady (`looseOxen`,
 * `looseHorses` – přejdou do jiné ohrady, až bude; stáda se nemění) a oheň přeskočí na obydlí jako
 * z hořícího domu (`spreadFrom`, los ze `seed`, dne a obydlí – zasažené domy hoří téhož dne).
 * Úsek a brána: jen zápis do kroniky s druhem hradby (stav mění `fortification-breach`).
 * Modla a svatyně: podťatá modla (u svatyně modla uprostřed) zmizí jako po pádu (`fallSacred`),
 * bez znesvěcení. Idempotentní pro den a stavbu; stavba, která nestojí, nic.
 */
export function destroyStructure(
  state: VillageState,
  day: number,
  ref: AttackedStructureRef,
  burned: boolean,
  seed: number,
): ChronicleEvent[] {
  if (ref.structure === 'section' || ref.structure === 'gate') {
    return fortificationEvent(state, day, ref, burned);
  }
  if (ref.structure === 'idol' || ref.structure === 'shrine') {
    const sacred = (state.sacredBuildings ?? []).find(
      (b) => b.id === ref.id && b.kind === ref.structure,
    );
    if (sacred === undefined) return [];
    fallSacred(state, day, [sacred]);
    return [{ day, kind: 'structure-destroyed', structure: ref.structure, id: ref.id }];
  }
  const pen = villagePens(state).find((p) => p.id === ref.id);
  if (pen === undefined || pen.builtDay === null) return [];
  const outline = penOutline(pen);
  releaseAnimals(state, pen);
  removePen(state, pen);
  const fireSeed = deriveSeed(seed, `pen:${ref.id}`);
  for (const id of spreadFrom(state, day, outline, fireSeed)) igniteDwelling(state, day, id);
  return [
    {
      day,
      kind: 'structure-destroyed',
      structure: 'pen',
      id: ref.id,
      ...(burned ? { burned: true as const } : {}),
    },
  ];
}
