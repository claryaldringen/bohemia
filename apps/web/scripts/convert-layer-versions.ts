/**
 * DOČASNÝ skript (28. 11. 2026, Martin: staré verze vrstev krajiny z kódu pryč, vsi převést):
 * převede vývojovou ves ze starých verzí vrstev krajiny (`INITIAL_` / `PREVIOUS_LAYER_VERSIONS`)
 * na `CURRENT_LAYER_VERSIONS` – `settlement.layer_versions` a stav vsi vůči nové krajině.
 *
 *   DATABASE_URL=postgres://postgres@127.0.0.1:5432/bohemia_layers \
 *     npx tsx apps/web/scripts/convert-layer-versions.ts <settlementId> [--dry]
 *   … <settlementId> --advance 365     # jen dopočet vsi hráče o N dní (advancePlayer jako worker)
 *
 * Na vývojové `bohemia` jen s `--bohemia` (pojistka). Stav se čte a zapisuje kodekem
 * (`readVillageState` / `writeVillageState`), sídlo a ves v jedné transakci.
 *
 * Co převod dělá se stavem (id překážek = zdroj × buňka mřížky × pořadí, nezávisí na poloze –
 * stejné id v nové vrstvě může, ale nemusí stát na stejném místě):
 *  1. Odstraněné překážky (`clearedObstacles`): id, které v nové vrstvě stojí na stejném místě, si
 *     záznam nechá; ostatní překážky nové vrstvy převezmou stav nejbližší staré překážky do
 *     `NEAR_M` (cesty, ohrady, milíře, kostel, hradby… – tvar stavby se nepočítá znovu).
 *  2. Přesně znovu (`withObstacleClearing` na nové vrstvě): pod obydlími, rozestavěnými obydlími,
 *     založenými díly polí a čtverci hřbitovů; zakládané díly a stavěné čtverce dostanou id nové
 *     vrstvy. Totéž čtverce sadů.
 *  3. Pokácené stromy (`felledTrees`): zůstanou jen ty, jejichž id v nové vrstvě stojí na stejném
 *     místě jako strom; ostatní se zahodí (strom stojí – klády už ves dostala).
 *  4. Průseky cest (`roads.swath`): stejná id zůstanou, zbytek dopočte `withRoadSwaths` (bez klád).
 *  5. Posvátné duby, háje a lom: stejné id, jinak nejbližší místo téhož druhu v nové vrstvě.
 *  6. Díly polí: přirozená úrodnost a plocha z nové krajiny (`fieldPartsFromCells`).
 */
import { performance } from 'node:perf_hooks';
import { Client } from 'pg';
import { createDatabase } from '@bohemia/db';
import { readVillageState, writeVillageState } from '@bohemia/db/village-state';
import {
  CURRENT_LAYER_VERSIONS,
  advancePlayer,
  cellObstacles,
  cemeteryPartsFromCells,
  dwellingObstacles,
  dwellingShape,
  checkDwellingPlacement,
  fieldPartsFromCells,
  generateLandscapeAttempt,
  obstacleChangesAt,
  obstacleIndex,
  obstacleKind,
  obstacleStatus,
  obstaclesInTile,
  obstaclesOf,
  sacredSitesOf,
  surfaceAt,
  tileOfWorldPoint,
  withObstacleClearing,
  withRoadSwaths,
  type Landscape,
  type LayerVersions,
  type ObstacleChange,
  type Grove,
  type ObstacleLayer,
  type SacredOak,
  type TileCell,
  type VillageState,
} from '@bohemia/game';
import {
  WORKER_LOCK_POOL_SIZE,
  cachedLandscapes,
  createGameDeps,
  createPlayerLocks,
} from '@bohemia/server';

/** Dosah převzetí stavu nejbližší staré překážky (m). */
const NEAR_M = 3;
/** Dosah náhrady posvátného dubu, háje a výchozu lomu (m). */
const SITE_M = 40;
const SAME_M = 0.5;
const TREE_KINDS = new Set(['tree', 'youngTree', 'snag']);

const url = process.env.DATABASE_URL ?? '';
const settlementId = process.argv[2] ?? '';
const dry = process.argv.includes('--dry');
const advanceAt = process.argv.indexOf('--advance');
const advanceDays = advanceAt >= 0 ? Number(process.argv[advanceAt + 1]) : 0;

if (!/^[0-9a-f-]{36}$/.test(settlementId)) throw new Error('Chybí id sídla (uuid).');
if (/\/bohemia$/.test(url) && !process.argv.includes('--bohemia'))
  throw new Error('Na vývojovou bohemia jen s --bohemia.');
if (!/\/bohemia[a-z0-9_]*$/.test(url)) throw new Error('DATABASE_URL musí mířit na bohemia*.');

interface Row {
  landscape_seed: number;
  layer_versions: LayerVersions;
  owner_id: string;
  premium_type: string | null;
  skeleton: unknown;
  vid: string;
  name: string;
}

const dist = (ax: number, az: number, bx: number, bz: number): number =>
  Math.sqrt((ax - bx) * (ax - bx) + (az - bz) * (az - bz));

/** Index nejbližší překážky vrstvy k bodu do `maxM` (po políčkách), −1 = žádná. */
function nearest(
  layer: ObstacleLayer,
  x: number,
  z: number,
  maxM: number,
  accept: (i: number) => boolean = () => true,
): number {
  const half = (layer.size * layer.cellSizeM) / 2;
  const tx = Math.floor((x + half) / layer.cellSizeM);
  const tz = Math.floor((z + half) / layer.cellSizeM);
  const reach = Math.ceil(maxM / layer.cellSizeM);
  let best = -1;
  let bestD = maxM;
  for (let y = tz - reach; y <= tz + reach; y++) {
    for (let xx = tx - reach; xx <= tx + reach; xx++) {
      if (xx < 0 || y < 0 || xx >= layer.size || y >= layer.size) continue;
      for (const i of obstaclesInTile(layer, xx, y)) {
        const d = dist(layer.x[i]!, layer.z[i]!, x, z);
        if (d <= bestD && accept(i)) {
          best = i;
          bestD = d;
        }
      }
    }
  }
  return best;
}

/** Co ve vsi leží u bodu: díl pole na políčku, jinak nejbližší bod stavu (x/z) do 40 m. */
function whatIsAt(state: VillageState, l: Landscape, x: number, z: number): string {
  const t = tileOfWorldPoint(l, x, z);
  const part = t ? state.parts.find((p) => p.cell?.x === t.x && p.cell?.y === t.y) : undefined;
  if (part) return `díl ${part.id} pole ${part.fieldId}`;
  let best = '';
  let bestD = 40;
  const walk = (v: unknown, p: string): void => {
    if (Array.isArray(v)) return v.forEach((x2, i) => walk(x2, `${p}[${i}]`));
    if (!v || typeof v !== 'object') return;
    const o = v as Record<string, unknown>;
    if (typeof o.x === 'number' && typeof o.z === 'number') {
      const d = dist(o.x, o.z, x, z);
      if (d < bestD) {
        bestD = d;
        best = `${p}${typeof o.id === 'number' ? ` id ${o.id}` : ''} ${d.toFixed(0)} m`;
      }
    }
    for (const [k, x2] of Object.entries(o)) if (k !== 'chronicle') walk(x2, `${p}.${k}`);
  };
  walk(state, '');
  return best === '' ? 'nic do 40 m' : best;
}

/** Index id v nové vrstvě, když tam stojí stejná překážka (druh) na stejném místě; jinak −1. */
function sameIndex(oldO: ObstacleLayer, newO: ObstacleLayer, id: number): number {
  const i = obstacleIndex(oldO, id);
  const j = obstacleIndex(newO, id);
  if (i < 0 || j < 0) return -1;
  if (obstacleKind(oldO, i) !== obstacleKind(newO, j)) return -1;
  return dist(oldO.x[i]!, oldO.z[i]!, newO.x[j]!, newO.z[j]!) <= SAME_M ? j : -1;
}

function landscapeOf(row: Row, versions: LayerVersions): Landscape {
  if (row.premium_type !== null || row.skeleton !== null)
    throw new Error(
      'Prémiová krajina nebo mapa z kostry – skript je jen pro průměrnou suchou mapu.',
    );
  return generateLandscapeAttempt(row.landscape_seed, versions);
}

interface Report {
  lines: string[];
}

function convert(
  state: VillageState,
  oldL: Landscape,
  newL: Landscape,
  report: Report,
): VillageState {
  const say = (s: string): void => void report.lines.push(s);
  const oldO = obstaclesOf(oldL);
  const newO = obstaclesOf(newL);
  const day = Math.max(0, state.lastDay);
  const next = structuredClone(state);

  // 1. odstraněné překážky – stejné id na stejném místě, jinak stav nejbližší staré překážky
  const clearedOld = new Map<number, number>();
  for (const c of state.clearedObstacles ?? []) clearedOld.set(c.id, c.day);
  const cleared = new Map<number, number>();
  let keptSame = 0;
  let byNear = 0;
  const rocks: string[] = [];
  for (let j = 0; j < newO.count; j++) {
    const id = newO.id[j]!;
    if (sameIndex(oldO, newO, id) >= 0) {
      const d = clearedOld.get(id);
      if (d !== undefined) {
        cleared.set(id, d);
        keptSame++;
      }
      continue;
    }
    const i = nearest(oldO, newO.x[j]!, newO.z[j]!, NEAR_M);
    const d = i >= 0 ? clearedOld.get(oldO.id[i]!) : undefined;
    if (d !== undefined && obstacleKind(newO, j) === 'outcrop') {
      // výchoz nikdo neodstraní – stojí v nové krajině tam, kde ves už má stavbu nebo cestu
      rocks.push(
        `(${newO.x[j]!.toFixed(0)}, ${newO.z[j]!.toFixed(0)}) ${whatIsAt(state, newL, newO.x[j]!, newO.z[j]!)}`,
      );
      continue;
    }
    if (d !== undefined) {
      cleared.set(id, d);
      byNear++;
    }
  }

  // 2. přesně znovu pod obydlími, díly a hřbitovy (zakládané díly a stavěné čtverce dostanou nová id)
  for (const p of next.parts) delete p.obstacles;
  for (const c of next.cemeteries ?? []) for (const s of c.squares) delete s.obstacles;
  const exact = withObstacleClearing(
    { ...next, clearedObstacles: undefined, felledTrees: [] },
    newO,
  );
  let byExact = 0;
  for (const c of exact.clearedObstacles ?? []) {
    if (!cleared.has(c.id)) byExact++;
    if (!cleared.has(c.id)) cleared.set(c.id, day);
  }
  const exactParts = new Map(exact.parts.map((p) => [p.id, p]));
  for (const p of next.parts) {
    const o = exactParts.get(p.id)?.obstacles;
    if (o) p.obstacles = o.filter((id) => !cleared.has(id));
  }
  (exact.cemeteries ?? []).forEach((c, ci) =>
    c.squares.forEach((s, si) => {
      const target = next.cemeteries![ci]!.squares[si]!;
      if (s.obstacles) target.obstacles = s.obstacles.filter((id) => !cleared.has(id));
    }),
  );
  // čtverce sadů jako díly polí
  const bare = obstacleStatus();
  let orchardIds = 0;
  for (const orchard of next.orchards ?? []) {
    for (const square of orchard.squares) {
      const ids = cellObstacles(newO, bare, square.cell).ids;
      if (square.obstacles) {
        square.obstacles = ids.filter((id) => !cleared.has(id));
      } else {
        for (const id of ids) {
          if (!cleared.has(id)) orchardIds++;
          if (!cleared.has(id)) cleared.set(id, day);
        }
      }
    }
  }
  // posvátná místa nové vrstvy se nekácí ani nemýtí (`protectedTrees`) – vesničané je při mýcení
  // nechají stát: kde je převod odstranil, zůstanou stát a ves je má jako ušetřené
  const sites = sacredSitesOf(newO);
  const oaks = new Map<number, SacredOak>();
  for (const o of state.sacredOaks ?? []) {
    const site = sites.oaks.find((s) => s.id === o.id);
    if (site) oaks.set(o.id, { ...o, x: site.x, z: site.z });
  }
  for (const site of sites.oaks) {
    const d = cleared.get(site.id);
    if (d !== undefined && !oaks.has(site.id))
      oaks.set(site.id, { id: site.id, day: d, x: site.x, z: site.z });
  }
  const groves = new Map<number, Grove>();
  const groveTrees = (g: { cells: readonly TileCell[] }): number[] =>
    g.cells
      .flatMap((c) => [...obstaclesInTile(newO, c.x, c.y)].map((i) => newO.id[i]!))
      .filter((id) => sites.protectedTrees.has(id));
  // háj na čtvercích založených polí: pole zůstane, stromy háje pod ním jsou odstraněné jako jiné
  // stromy pod polem (háj se nepočítá jako ušetřený) – otázka pro Martina
  const partTiles = new Set(
    next.parts.flatMap((p) => (p.cell ? [p.cell.y * newO.size + p.cell.x] : [])),
  );
  const overField = new Set<number>();
  for (const site of sites.groves) {
    const onParts = site.cells.filter((c) => partTiles.has(c.y * newO.size + c.x));
    if (onParts.length > 0) {
      for (const id of groveTrees(site)) overField.add(id);
      const fields = [
        ...new Set(
          next.parts
            .filter((p) => p.cell && onParts.some((c) => c.x === p.cell!.x && c.y === p.cell!.y))
            .map((p) => p.fieldId),
        ),
      ];
      say(
        `  KONFLIKT háj ${site.id} (${site.x.toFixed(0)}, ${site.z.toFixed(0)}), ${site.cells.length} čtverců, ` +
          `z toho ${onParts.length} na dílech pole ${fields.join(', ')} – pole zůstane, háj se nešetří`,
      );
      continue;
    }
    const old = state.groves?.find((g) => g.id === site.id);
    const days = groveTrees(site).flatMap((id) => (cleared.has(id) ? [cleared.get(id)!] : []));
    if (!old && days.length === 0) continue;
    groves.set(site.id, {
      id: site.id,
      day: old?.day ?? Math.min(...days),
      x: site.x,
      z: site.z,
      cells: site.cells.map((c) => ({ ...c })),
      oaks: site.oaks,
    });
  }
  let unCleared = 0;
  for (const id of sites.protectedTrees) if (!overField.has(id) && cleared.delete(id)) unCleared++;
  say(
    `Posvátné duby: ${state.sacredOaks?.length ?? 0} → ${oaks.size} (stejné id ${[...oaks.keys()].filter((id) => state.sacredOaks?.some((o) => o.id === id)).length}); ` +
      `háje: ${state.groves?.length ?? 0} → ${groves.size}; chráněných stromů vráceno z odstraněných ${unCleared}`,
  );
  if (oaks.size > 0 || next.sacredOaks)
    next.sacredOaks = [...oaks.values()].sort((a, b) => a.id - b.id);
  if (groves.size > 0 || next.groves)
    next.groves = [...groves.values()].sort((a, b) => a.id - b.id);

  next.clearedObstacles = [...cleared]
    .map(([id, d]): ObstacleChange => ({ id, day: d }))
    .sort((a, b) => a.day - b.day || a.id - b.id);
  const onParts = rocks.filter((r) => r.includes(' díl '));
  const elsewhere = rocks.filter((r) => !r.includes(' díl '));
  if (onParts.length > 0)
    say(
      `Výchozy nové vrstvy na dílech polí (díl je obejde, plocha dílu se zmenší): ${onParts.length}× ${onParts.slice(0, 12).join('; ')}`,
    );
  if (elsewhere.length > 0)
    say(
      `  KONFLIKT výchozy nové vrstvy na místě odstraněných překážek mimo pole: ${elsewhere.length}× ${elsewhere.slice(0, 12).join('; ')}`,
    );
  say(
    `Odstraněné překážky: staré ${state.clearedObstacles?.length ?? 0} → nové ${next.clearedObstacles.length} ` +
      `(stejné id ${keptSame}, podle nejbližší staré do ${NEAR_M} m ${byNear}, přesně pod obydlími/díly/hřbitovy ${byExact}, sady ${orchardIds})`,
  );

  // 3. pokácené stromy – jen stejný strom na stejném místě
  const felled = (state.felledTrees ?? []).filter((f) => {
    const j = sameIndex(oldO, newO, f.id);
    return (
      j >= 0 &&
      TREE_KINDS.has(obstacleKind(newO, j)) &&
      !cleared.has(f.id) &&
      !sites.protectedTrees.has(f.id)
    );
  });
  say(`Pokácené stromy: ${state.felledTrees?.length ?? 0} → ${felled.length} (ostatní zahozeny)`);
  next.felledTrees = felled;

  // 4. průseky cest – stejná id zůstanou, zbytek dopočte withRoadSwaths
  let swathed = next;
  if (next.roads) {
    const oldSwath = next.roads.swath ?? [];
    const keep = oldSwath.filter((id) => sameIndex(oldO, newO, id) >= 0 && !cleared.has(id));
    next.roads.swath = keep;
    delete next.roads.swathChecked;
    for (const r of next.roads.roads) delete r.swath;
    swathed = withRoadSwaths(next, newO, newL);
    say(
      `Průseky cest: ${oldSwath.length} → ${swathed.roads?.swath?.length ?? 0} (stejné id ${keep.length})`,
    );
  }
  const out = swathed;

  // lom – stejný výchoz, jinak nejbližší výchoz nové vrstvy
  for (const q of out.quarries ?? []) {
    const j = sameIndex(oldO, newO, q.outcropId);
    if (j >= 0) {
      say(`Lom ${q.outcropId}: výchoz v nové vrstvě stejný`);
      continue;
    }
    const i = nearest(newO, q.x, q.z, SITE_M, (k) => obstacleKind(newO, k) === 'outcrop');
    if (i < 0) {
      say(
        `KONFLIKT lom ${q.outcropId} (${q.x.toFixed(0)}, ${q.z.toFixed(0)}): žádný výchoz do ${SITE_M} m – id ponecháno`,
      );
      continue;
    }
    const d = dist(newO.x[i]!, newO.z[i]!, q.x, q.z);
    say(`Lom ${q.outcropId} → výchoz ${newO.id[i]} (${d.toFixed(1)} m od plochy lomu)`);
    q.outcropId = newO.id[i]!;
  }
  for (const c of out.constructions) {
    if (c.burntObstacles)
      c.burntObstacles = c.burntObstacles.filter((id) => obstacleIndex(newO, id) >= 0);
  }
  return out;
}

/** Díly polí a čtverce hřbitovů vůči nové krajině – konflikty, úrodnost; díly přepíše. */
function checkLand(state: VillageState, oldL: Landscape, newL: Landscape, report: Report): void {
  const say = (s: string): void => void report.lines.push(s);
  const newO = obstaclesOf(newL);
  const fields = new Map(state.fields.map((f) => [f.id, f]));
  let oldSum = 0;
  let newSum = 0;
  let n = 0;
  const lost: string[] = [];
  for (const part of state.parts) {
    if (!part.cell) continue;
    const grid = fields.get(part.fieldId)?.grid;
    const preview = fieldPartsFromCells(newL, null, [part.cell], [], newO, grid);
    const fresh = preview.parts[0];
    if (!fresh) {
      if (!grid) {
        const f = newL.fertility[part.cell.y * newL.size + part.cell.x]!;
        oldSum += part.naturalFertility;
        newSum += f;
        n++;
        part.naturalFertility = f;
      }
      lost.push(
        `díl ${part.id} pole ${part.fieldId} [${part.cell.x},${part.cell.y}] ${preview.sacredCells.length > 0 ? 'háj' : preview.blockedCells.length > 0 ? 'blokováno' : (preview.check.reason ?? 'bez dílu')} ` +
          `(povrch ${surfaceAt(oldL, part.cell.x, part.cell.y)} → ${surfaceAt(newL, part.cell.x, part.cell.y)}, ${part.state}${part.crop ? ` ${part.crop}` : ''})`,
      );
      continue;
    }
    oldSum += part.naturalFertility;
    newSum += fresh.naturalFertility;
    n++;
    part.naturalFertility = fresh.naturalFertility;
    part.areaM2 = fresh.areaM2;
  }
  say(
    `Díly polí: ${state.parts.length}, úrodnost (přirozená, průměr) ${(oldSum / Math.max(1, n)).toFixed(1)} → ${(newSum / Math.max(1, n)).toFixed(1)}; bez dílu v nové krajině ${lost.length} (úrodnost z políčka krajiny, plocha beze změny)`,
  );
  for (const l of lost.slice(0, 40)) say(`  KONFLIKT ${l}`);
  for (const c of state.cemeteries ?? []) {
    for (const s of c.squares) {
      const preview = cemeteryPartsFromCells(newL, null, [s.cell], [], newO, c.grid);
      if (preview.squares.length === 0)
        say(
          `  KONFLIKT hřbitov ${c.id} čtverec [${s.cell.x},${s.cell.y}]: ${preview.sacredCells.length > 0 ? 'háj' : (preview.check.reason ?? 'bez čtverce')}`,
        );
    }
  }
  for (const d of state.dwellings) {
    const check = checkDwellingPlacement(newL, null, d.type, d.position, newO);
    const old = checkDwellingPlacement(oldL, null, d.type, d.position, obstaclesOf(oldL));
    if (!check.ok)
      say(
        `  KONFLIKT obydlí ${d.id} (${d.type}) na (${d.position.x.toFixed(0)}, ${d.position.z.toFixed(0)}): ${check.reason}${old.ok ? '' : ` (i ve staré: ${old.reason})`}`,
      );
  }
}

/** Body stavu (x/z, position) – které padnou do vody nové krajiny a ve staré ve vodě nebyly. */
function wetPoints(state: VillageState, oldL: Landscape, newL: Landscape, report: Report): void {
  const hits = new Map<string, number>();
  const examples = new Map<string, string>();
  const walk = (v: unknown, p: string): void => {
    if (Array.isArray(v)) return v.forEach((x) => walk(x, `${p}[]`));
    if (!v || typeof v !== 'object') return;
    const o = v as Record<string, unknown>;
    if (typeof o.x === 'number' && typeof o.z === 'number') {
      const tn = tileOfWorldPoint(newL, o.x, o.z);
      const to = tileOfWorldPoint(oldL, o.x, o.z);
      if (
        tn &&
        to &&
        surfaceAt(newL, tn.x, tn.y) === 'water' &&
        surfaceAt(oldL, to.x, to.y) !== 'water'
      ) {
        hits.set(p, (hits.get(p) ?? 0) + 1);
        if (!examples.has(p)) examples.set(p, `(${o.x.toFixed(0)}, ${o.z.toFixed(0)})`);
      }
    }
    for (const [k, x] of Object.entries(o)) walk(x, /^\d+$/.test(k) ? `${p}.#` : `${p}.${k}`);
  };
  walk(state, '');
  report.lines.push(`Body stavu nově ve vodě: ${hits.size === 0 ? 'žádné' : ''}`);
  for (const [p, n] of hits) report.lines.push(`  KONFLIKT ${n}× ${p} např. ${examples.get(p)}`);
}

/** Stojící překážky pod obydlími, založenými díly, čtverci sadů a hřbitovů (bez výchozů – ty zůstávají). */
function standingUnder(state: VillageState, l: Landscape): string {
  const layer = obstaclesOf(l);
  const status = obstacleStatus(obstacleChangesAt(state, state.lastDay));
  const fieldTiles = new Set([
    ...state.parts.flatMap((p) => (p.cell ? [p.cell.y * layer.size + p.cell.x] : [])),
    ...(state.cemeteries ?? []).flatMap((c) =>
      c.squares.map((s) => s.cell.y * layer.size + s.cell.x),
    ),
  ]);
  const sacred = sacredSitesOf(layer).protectedTrees;
  const count = (ids: readonly number[]): number =>
    ids.filter(
      (id) => obstacleKind(layer, obstacleIndex(layer, id)) !== 'outcrop' && !sacred.has(id),
    ).length;
  const woodTiles = new Set((state.woods ?? []).map((w) => w.cell.y * layer.size + w.cell.x));
  const dwellings = state.dwellings.reduce(
    (n, d) =>
      n +
      count(dwellingObstacles(layer, status, d.type, d.position, dwellingShape(d), fieldTiles).ids),
    0,
  );
  const parts = state.parts
    .filter(
      (p) => p.cell && p.state !== 'founding' && !woodTiles.has(p.cell.y * layer.size + p.cell.x),
    )
    .reduce((n, p) => n + count(cellObstacles(layer, status, p.cell!).ids), 0);
  const orchards = (state.orchards ?? [])
    .flatMap((o) => o.squares.filter((q) => !q.obstacles))
    .reduce((n, q) => n + count(cellObstacles(layer, status, q.cell).ids), 0);
  const cemeteries = (state.cemeteries ?? [])
    .flatMap((c) => c.squares.filter((q) => !q.obstacles))
    .reduce((n, q) => n + count(cellObstacles(layer, status, q.cell).ids), 0);
  return `obydlí ${dwellings}, díly ${parts} (bez lesů vsi a posvátných stromů), sady ${orchards}, hřbitovy ${cemeteries}`;
}

/** Dospělé stojící stromy do 600 m od středu vsi. */
function forestAround(state: VillageState, l: Landscape): number {
  const layer = obstaclesOf(l);
  const status = obstacleChangesAt(state, state.lastDay);
  const gone = new Set([...status.removed, ...status.stumps, ...status.saplings]);
  const half = (l.size * l.cellSizeM) / 2;
  const cx = -half + (l.villageSite.x + 0.5) * l.cellSizeM;
  const cz = -half + (l.villageSite.y + 0.5) * l.cellSizeM;
  let n = 0;
  for (let i = 0; i < layer.count; i++) {
    if (obstacleKind(layer, i) !== 'tree' || gone.has(layer.id[i]!)) continue;
    if (dist(layer.x[i]!, layer.z[i]!, cx, cz) <= 600) n++;
  }
  return n;
}

/** Ve stavu nezůstalo id staré vrstvy, které v nové není. */
function staleIds(state: VillageState, oldL: Landscape, newL: Landscape): string[] {
  const oldIds = new Set(obstaclesOf(oldL).id);
  const newIds = new Set(obstaclesOf(newL).id);
  const paths = new Map<string, number>();
  const walk = (v: unknown, p: string): void => {
    if (typeof v === 'number') {
      if (v >= 4_194_304 && oldIds.has(v) && !newIds.has(v)) paths.set(p, (paths.get(p) ?? 0) + 1);
    } else if (Array.isArray(v)) v.forEach((x) => walk(x, `${p}[]`));
    else if (v && typeof v === 'object')
      for (const [k, x] of Object.entries(v)) walk(x, /^\d+$/.test(k) ? `${p}.#` : `${p}.${k}`);
  };
  walk(state, '');
  return [...paths].map(([p, n]) => `${n}× ${p}`);
}

function numbers(state: VillageState): Record<string, number> {
  const stacks = (state.logStacks ?? []).reduce((s, l) => s + l.logs, 0);
  return {
    den: state.lastDay,
    lidé: state.people.length,
    obydlí: state.dwellings.length,
    díly: state.parts.length,
    klády: state.woodLogs ?? 0,
    'klády na hromadách': stacks,
    'zásoby kg': state.storesKg,
    'seno kg': state.hay?.kg ?? 0,
    štěstí: state.happiness?.value ?? 50,
  };
}

async function main(): Promise<void> {
  const client = new Client({ connectionString: url });
  await client.connect();
  const { rows } = await client.query<Row>(
    `select s.landscape_seed, s.layer_versions, s.owner_id, s.premium_type, s.skeleton, v.id as vid, v.name
       from settlement s join village v on v.settlement_id = s.id where s.id = $1`,
    [settlementId],
  );
  const row = rows[0];
  if (!row) {
    // sídlo bez vsi (založené, ves nevznikla) – jen verze vrstev
    console.log(`Sídlo ${settlementId} nemá ves – jen layer_versions.`);
    if (!dry)
      await client.query('update settlement set layer_versions = $2::jsonb where id = $1', [
        settlementId,
        JSON.stringify(CURRENT_LAYER_VERSIONS),
      ]);
    await client.end();
    return;
  }

  if (advanceAt >= 0) {
    const before = await readVillageState(client, row.vid);
    if (!before) throw new Error('Ves bez stavu.');
    const target = before.lastDay + advanceDays;
    const locks = createPlayerLocks(url, WORKER_LOCK_POOL_SIZE);
    const deps = {
      ...createGameDeps(createDatabase(url), {
        landscapes: cachedLandscapes(8),
        pause: () => null,
        locks: locks.locks,
      }),
      now: () => performance.now(),
    };
    const started = performance.now();
    for (let round = 0; round < 1000; round++) {
      const step = await advancePlayer(deps, {
        playerId: row.owner_id,
        today: target,
        stepDays: 365,
      });
      if (step.outcome !== 'done')
        throw new Error(`Dopočet: ${step.outcome} ${String(step.error?.cause)}`);
      const s = await readVillageState(client, row.vid);
      if (!s || s.lastDay >= target || step.villages === 0) break;
    }
    const after = await readVillageState(client, row.vid);
    console.log(
      `${row.name} ${JSON.stringify(row.layer_versions)} dopočet ${advanceDays} dní za ${((performance.now() - started) / 1000).toFixed(1)} s`,
    );
    console.log(
      JSON.stringify({ před: numbers(before), po: after ? numbers(after) : null }, null, 1),
    );
    const digest = await client.query(
      `select digest->'food' as food, digest->'hunger' as hunger, digest->'people' as people from village where id = $1`,
      [row.vid],
    );
    console.log('souhrn', JSON.stringify(digest.rows[0]));
    await client.end();
    process.exit(0);
  }

  // zámek řádku vsi po celý převod – worker ani web ji mezitím neuloží (jejich uložení počká
  // a pak narazí na verzi, načtou převedený stav znovu)
  await client.query('BEGIN');
  await client.query('select id from village where id = $1 for update', [row.vid]);
  const state = await readVillageState(client, row.vid);
  if (!state) throw new Error('Ves bez stavu.');
  const oldL = landscapeOf(row, row.layer_versions);
  const newL = landscapeOf(row, CURRENT_LAYER_VERSIONS);
  const report: Report = { lines: [] };
  report.lines.push(
    `${row.name}: vrstvy ${JSON.stringify(row.layer_versions)} → ${JSON.stringify(CURRENT_LAYER_VERSIONS)}, den ${state.lastDay}`,
  );
  report.lines.push(
    `Střed vsi: [${oldL.villageSite.x},${oldL.villageSite.y}] → [${newL.villageSite.x},${newL.villageSite.y}]`,
  );
  report.lines.push(`Les do 600 m (dospělé stojící stromy) před: ${forestAround(state, oldL)}`);
  report.lines.push(
    `Části stavu: ${Object.entries(state)
      .filter(([, v]) => Array.isArray(v) && v.length > 0)
      .map(([k, v]) => `${k} ${(v as unknown[]).length}`)
      .join(', ')}`,
  );
  const converted = convert(state, oldL, newL, report);
  checkLand(converted, oldL, newL, report);
  wetPoints(converted, oldL, newL, report);
  report.lines.push(`Les do 600 m po: ${forestAround(converted, newL)}`);
  report.lines.push(
    `Stojící překážky pod stavbami (bez výchozů) před: ${standingUnder(state, oldL)}; po: ${standingUnder(converted, newL)}`,
  );
  const stale = staleIds(converted, oldL, newL);
  report.lines.push(
    `Id staré vrstvy ve stavu, která v nové nejsou: ${stale.length === 0 ? 'žádná' : stale.join(', ')}`,
  );
  console.log(report.lines.join('\n'));
  if (dry) {
    await client.query('ROLLBACK');
    await client.end();
    return;
  }
  try {
    await client.query('update settlement set layer_versions = $2::jsonb where id = $1', [
      settlementId,
      JSON.stringify(CURRENT_LAYER_VERSIONS),
    ]);
    await writeVillageState(client, row.vid, converted);
    await client.query('COMMIT');
    console.log('Zapsáno.');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
  await client.end();
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
