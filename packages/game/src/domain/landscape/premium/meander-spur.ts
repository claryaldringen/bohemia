import { detAtan2, detCos, detSin, length2, smoothstep } from '../det-math';
import { distanceToMask } from '../grid';
import { createRandom } from '../random';
import { heightAt } from '../stream';
import type { Terrain } from '../terrain';
import { CELL_SIZE_M, type StreamPoint, type TownPlain } from '../types';
import {
  addSkeletonSpur,
  landRegion,
  nearPlateau,
  RIVER,
  SPUR,
  spurFit,
  type SpurPlan,
  type SpurSize,
} from './river';
import { meanderCores } from './river-floodplain';

// Skalní meandr (premium-landscapes.md – Skalní meandr, Martin
// 30. 11. 2026; vzor Český Krumlov, Loket, Rožmberk): řeka kostry se zaklesnutými meandry (terén
// mapy z kostry s `incised` – `skeleton/meanders.ts`) se zařízne do vrchoviny – údolí 40–80 m
// hluboké, na vnější straně ohybů skalní stěny, uvnitř smyček louky a mírný svah. V jádru velkého
// ohybu u brodu skalní ostrožna – plošina ≈ 5 ha 30–50 m nad řekou se šíjí, ze tří stran skalní
// čela nad vodou. Část mapy, kudy přitéká potok, je rovina na úrovni dna údolí (Martin 30. 11.
// 2026: „tu část, po které přitéká potok, nech plochou ať nemusíš dělat vodopády“) – údolí řeky
// se do ní u soutoku pod ostrožnou otevře a stezka kostry po ní dojde k brodu. Dvě podoby (Martin
// 30. 11. 2026 – Dvě podoby, Loket a Krumlov; los v `incisedBelt`): Loket – plošina pro hrad
// i celé město vyplní jádro velké smyčky (`loket`), Krumlov – ostrožna ≈ 5 ha v jednom velkém
// ohybu a rovina města na dně údolí nad povodní v jádru vedlejšího (`town`). Terén počítá jen
// server při generování; prvky typu hledá `water.ts` z hotové krajiny. Čísla jsou návrh Clauda,
// doladí je kalibrace.

/** Údolí a ostrožna (návrh Clauda, 30. 11. 2026). */
export const MEANDER_SPUR = {
  /** Hloubka údolí – vrchovina nad hladinou řeky (m). */
  valleyDepthM: [40, 80],
  /** Plošina ostrožny nad hladinou řeky (m), aspoň `belowUplandM` pod vrchovinou. */
  heightM: [30, 50],
  belowUplandM: 5,
  /**
   * Čelo ostrožny: svah od okraje plošiny (m na políčko – ≈ 43°, skála) a stěna u vody nejvýš
   * `bankWallM` – plošina je od vody `SPUR.bankGap` + (výška − `bankWallM`) / `faceFallM`.
   */
  faceFallM: 14,
  bankWallM: 10,
  /**
   * Svahy údolí řeky (Martin 2. 12. 2026: „česká údolí nebývají tak strmé kaňony“; návrh Clauda):
   * dno podél vody (políčka) a nejprudší místo svahu (m na políčko) – svah je esovka (smoothstep)
   * od dna po vrchovinu: vyduté úpatí, zaoblená hrana, průměr 2/3 nejprudšího. Rovný úsek
   * (≈ 0,22 m/m, ve scéně s výškami ×3 ≈ 34°) a vnější strana ohybu (≈ 0,28 m/m, ≈ 40°) jsou
   * zalesněné svahy, vnitřní strana (louky a mírný svah) pozvolná. Břeh je plně vnější nebo
   * vnitřní, když má ohyb poloměr nejvýš `bendRadiusCells`; zakřivení se měří na `curveCells`
   * po obou stranách bodu osy. Dřív (do 2. 12. 2026) přímá stěna 9 / 14 / 5 m na políčko – kaňon.
   */
  straight: { floorCells: 1.5, wallFallM: 3.3 },
  outer: { floorCells: 0.5, wallFallM: 4.2 },
  inner: { floorCells: 4, wallFallM: 2 },
  bendRadiusCells: 14,
  curveCells: 4,
  /**
   * Skalní výchozy na nárazovém břehu (návrh Clauda, 2. 12. 2026): na vnější straně ohybu je svah
   * v krátkých úsecích strmější až na `wallFallM` (nad mezí srázu – skála) – vlna podél osy řeky
   * s délkou `periodCells` políček (fáze ze seedu), skála kde je vlna nad `wave` (smoothstep),
   * úměrně tomu, jak moc je břeh vnější.
   */
  outerRock: { wallFallM: 8, periodCells: 36, wave: [0.6, 0.9] },
  /** U brodu svahy jako na vnitřní straně (stezka sejde k vodě) – plně do `fordCells[0]` podél osy. */
  fordCells: [6, 14],
  /**
   * Rovina potoka (Martin 30. 11. 2026): krajina do `floorCells` políček od osy potoka zůstane
   * na původní výšce (dno údolí, pár metrů nad řekou), dál stoupá `wallFallM` m na políčko
   * (0,22 m/m; do 2. 12. 2026 4 m – Česká údolí, ne kaňony) k vrchovině. Ostrožnu a šíji
   * rovina nezasáhne – na straně ostrožny zůstane vrchovina do `guardCells` od osy ostrožny se
   * šíjí, potok tam teče úzkým dnem `narrowCells`.
   */
  plain: { floorCells: 10, wallFallM: 3.3, guardCells: 11, narrowCells: 2 },
  /**
   * Jádro smyčky se zdvihem údolí nezvedne až za šíji (`SPUR.neckLength` za plošinou), dál se
   * plynule (`neckBlendCells`) zvedne k vrchovině; do stran končí jádro `coreFadeCells` políček za
   * koncem přechodu (od středu ostrožny) – tvar jádra dá masiv ostrožny (`massif`). Delší přechody
   * než dřív (6 a 4–10) – návrh Clauda 1. 12. 2026, hrdlo smyčky bez stěny.
   */
  neckBlendCells: 10,
  coreFadeCells: [4, 14],
  /**
   * Masiv ostrožny (Martin 1. 12. 2026: „Ta rovná skalní stěna v českých podmínkách vypadá divně.
   * Také je nějaký strmý sráz mezi tou šíjí v každé mapě.“; návrh Clauda): plošina nestojí jako
   * buben na louce – plošina a šíje jsou hřbet, jehož boky klesají až k vodě (zaoblená hrana,
   * strmý střed, suťový svah – `smoothstep` od okraje hřbetu po `bankCells` před vodou; před
   * šíjí nejvýš přes převýšení / `forestFallM` políček, dál k vodě zůstane dno údolí – k šíji
   * mez plynule mizí, boky šíje klesají až k ramenům řeky jako svahy údolí). Kde řeka podemílá
   * blízko pod plošinou, je svah strmý a skalní (`CLIFF_WALLS.tall` – úsek 30 m aspoň 0,8 m/m),
   * jinde zalesněný (průměr `forestFallM` m na políčko – smoothstep má sklon až 1,5× průměru,
   * ve scéně s výškami ×3 ≈ 46°, pod skalní texturou `CLIFF_FACE`); nejstrmější místo nejvýš
   * `maxFallM` m na políčko – svislé čelo různé výšky dá až scéna na stěně (render-surface.ts –
   * `CLIFF_RELIEF`). Mimo stranu
   * šíje (plně před středem, k šíji do `rockFrontShare` poloosy) je svah na `rockWaves` úsecích
   * obvodu (vlna nad `rockWave` – smoothstep) strmější až o `rockShare` – skalní čela přerušovaná
   * lesem, jen nad vodou: pata skalního úseku nejvýš `rockWaterCells` políček od vody (Martin
   * 2. 12. 2026: „česká údolí nebývají tak strmé kaňony“ – ne skalní stěna z louky na dně údolí;
   * dál od vody zalesněný svah). Obrys plošiny
   * nepravidelný – poloměr elipsy ± `outlineShare` ze dvou vln (`outlineWaves` na obvod, fáze ze
   * seedu), plošina aspoň `waterGapCells` od vody. Šíje je hřbet od plošiny přes sedlo `saddleM`
   * pod plošinou k vrchovině, její boky jsou svahy údolí. Za šíjí hřeben stoupá k vrchovině
   * nejvýš `ridgeFallM` m na políčko (≈ 7 % – vůz projede, `CART_ROUTES.maxGrade`; náběh
   * `ridgeEaseCells`) a hrdlo smyčky se mu přizpůsobí (Martin 1. 12. 2026: „pořád před šíjí vidím
   * výraznou stěnu, která je pravděpodobně neschůdná“ – `throatCap`, `ridgeOut`: osa na rampě,
   * dokud v pásu `ridgeProbeCells` krajina sahá aspoň `ridgeProbeM` pod ni, boky hřebene přes
   * převýšení / `ridgeSideFallM`). Mírný svah na straně šíje (průměr do
   * `gentleFallM` m na políčko, pak plynule) úrodnost nepočítá – vidí ho jako dno smyčky
   * (`Terrain.tilt`, jako svah od roviny potoka k vrchovině).
   */
  massif: {
    outlineShare: 0.15,
    outlineWaves: [4, 7],
    waterGapCells: 2,
    bankCells: 0.5,
    forestFallM: 3.5,
    maxFallM: 12,
    rockShare: 0.6,
    rockWaves: 2,
    rockWave: [0.2, 0.8],
    rockFrontShare: 0.4,
    rockWaterCells: [6, 12],
    gentleFallM: [4, 8],
    saddleM: 2,
    ridgeFallM: 1.1,
    ridgeEaseCells: 6,
    ridgeProbeCells: 8,
    ridgeProbeM: 6,
    ridgeSideFallM: 2.5,
  },
  /** Potok s údolím stoupne, ale hladina od ústí proti proudu nejvýš o tolik m na políčko. */
  streamDropM: 1.2,
  /** Kolik jader smyček zkusit (nejblíž brodu první) a o kolik stupňů natočit šíji. */
  tries: 400,
  turnDeg: [0, 20, -20, 40, -40],
  /** Kontrola typu: brod a ústí potoka nejvýš tolik m od středu ostrožny (pod ostrožnou). */
  fordMaxM: 520,
  mouthMaxM: 560,
  /**
   * Loket: plošina pro hrad i celé město v jádru velké smyčky – poloosy podél a napříč (políčka,
   * ≈ 16,9 ha); když se nevejde, zkusí se menší (`shrink` × poloosy). Kontrola typu: plošina aspoň
   * `minPlateauHa`, brod a ústí potoka dál od středu (okraj plošiny je dál od středu).
   */
  loket: {
    halfLength: 16.5,
    halfWidth: 14.5,
    shrink: [1, 0.95, 0.9, 0.85],
    minPlateauHa: 12,
    /** Brod a ústí potoka od středu větší plošiny (m) – místo `fordMaxM` / `mouthMaxM`. */
    fordMaxM: 720,
    mouthMaxM: 720,
  },
  /**
   * Krumlov: rovina města v jádru vedlejšího velkého ohybu – souš od nejhlubšího místa jádra do
   * `radiusCells` (≈ 10 ha, kolik dovolí voda), `heightM` nad hladinou řeky (dno údolí nad
   * tisíciletou vodou 3,5 m – disasters.md, Povodeň), od vody aspoň `waterGapCells`; od okraje
   * roviny svah `wallFallM` (m na políčko, do 2. 12. 2026 5) k vodě i k úbočí. Rovina aspoň `spurGapCells` od
   * plošiny ostrožny (a mimo její šíji – plošina rozšířená o `SPUR.neckLength`), `villageCells`
   * od místa pro vesnici, bez tůněk; zkusí se `tries` nejhlubších jader a vezme první s plochou
   * aspoň `targetHa`, jinak největší. Kontrola typu: rovná plocha (nejvýš `flatM` od výšky roviny)
   * aspoň `minHa`.
   */
  town: {
    radiusCells: 15,
    heightM: [5, 7],
    waterGapCells: 2,
    wallFallM: 3.5,
    spurGapCells: 4,
    villageCells: 22,
    tries: 120,
    targetHa: 10,
    flatM: 0.5,
    minHa: 7,
  },
} as const;

type Cell = { x: number; y: number };

/** Svah údolí u bodu osy na jedné straně: dno (políčka) a nejprudší místo esovky (m na políčko). */
interface Bank {
  readonly floor: number;
  readonly wall: number;
}

/**
 * Esovka svahu údolí (smoothstep) do výšky `rise` (m) v místě s dosahem `reach` – vzdálenost od
 * paty (políčka) × nejprudší místo svahu (m na políčko): svah je dlouhý 1,5 × převýšení /
 * nejprudší, průměr 2/3 nejprudšího. Nižší svah (menší `rise`) je stejně prudký a kratší.
 */
export function valleyRise(rise: number, reach: number): number {
  if (reach <= 0 || rise <= 0) return 0;
  return rise * smoothstep(0, 1.5 * rise, reach);
}

/** Střed jediného brodu toku (prostřední mělký bod), nebo null. */
export function singleFordPoint(course: readonly StreamPoint[]): StreamPoint | null {
  const shallow = course.filter((p) => p.shallow);
  return shallow[Math.floor(shallow.length / 2)] ?? null;
}

/** Svah údolí pro „vnitřnost“ t (−1 vnější strana ohybu, 0 rovně, 1 vnitřní). */
function bankOf(t: number): Bank {
  const S = MEANDER_SPUR.straight;
  const E = t >= 0 ? MEANDER_SPUR.inner : MEANDER_SPUR.outer;
  const k = Math.min(1, Math.abs(t));
  return {
    floor: S.floorCells + (E.floorCells - S.floorCells) * k,
    wall: S.wallFallM + (E.wallFallM - S.wallFallM) * k,
  };
}

/**
 * Svahy údolí po bodech osy řeky – pro levou a pravou stranu. Zakřivení z bodů `curveCells` před
 * a za bodem: na straně středu ohybu vnitřní svah, na druhé vnější; u brodu vnitřní na obou.
 */
function banksAlong(
  river: readonly StreamPoint[],
  ford: StreamPoint | null,
  rockPhase: number,
): { left: Bank[]; right: Bank[] } {
  const V = MEANDER_SPUR;
  const s: number[] = [0];
  for (let k = 1; k < river.length; k++) {
    s.push(s[k - 1]! + length2(river[k]!.x - river[k - 1]!.x, river[k]!.y - river[k - 1]!.y));
  }
  const fordS = ford ? s[river.indexOf(ford)]! : null;
  const left: Bank[] = [];
  const right: Bank[] = [];
  let a = 0;
  let b = 0;
  river.forEach((p, k) => {
    while (a < k && s[k]! - s[a]! > V.curveCells) a++;
    while (b < river.length - 1 && s[b]! - s[k]! < V.curveCells) b++;
    const pa = river[a]!;
    const pb = river[b]!;
    const d1 = { x: p.x - pa.x, y: p.y - pa.y };
    const d2 = { x: pb.x - p.x, y: pb.y - p.y };
    const l1 = length2(d1.x, d1.y);
    const l2 = length2(d2.x, d2.y);
    // Zakřivení ≈ sin(stočení) / délka; kladné = střed ohybu vlevo (kladný vektorový součin).
    const curve = l1 > 0 && l2 > 0 ? (d1.x * d2.y - d1.y * d2.x) / (l1 * l2) / ((l1 + l2) / 2) : 0;
    const c = Math.max(-1, Math.min(1, curve * V.bendRadiusCells));
    const near =
      fordS === null ? 0 : 1 - smoothstep(V.fordCells[0], V.fordCells[1], Math.abs(s[k]! - fordS));
    // u brodu plynule k vnitřní straně (1) – vnější strana ohybu (záporné) jinde zůstane
    const R = V.outerRock;
    const wave = smoothstep(
      R.wave[0],
      R.wave[1],
      detSin((2 * Math.PI * s[k]!) / R.periodCells + rockPhase),
    );
    const rocky = (t: number): Bank => {
      const bank = bankOf(t);
      const outer = Math.max(0, -t) * wave;
      return outer > 0 ? { ...bank, wall: bank.wall + (R.wallFallM - bank.wall) * outer } : bank;
    };
    left.push(rocky(c + (1 - c) * near));
    right.push(rocky(-c + (1 + c) * near));
  });
  return { left, right };
}

/**
 * Dosah svahu údolí řeky v každém políčku mimo vodu řeky (`valleyRise` – stoupnutí do libovolné
 * výšky): nejmenší přes body osy z „(vzdálenost od okraje vody − dno) × nejprudší místo svahu“ –
 * pořadí esovek se s výškou nemění, takže minimum dává plynulé údolí i tam, kde se svahy obou
 * stran ohybu potkají, a nižší svah (u roviny vsi) jen kratší. `peak` – nejprudší místo svahu
 * u nejbližšího bodu (úrodnost).
 */
function valleyReach(
  size: number,
  riverWater: Uint8Array,
  river: readonly StreamPoint[],
  ford: StreamPoint | null,
  rockPhase: number,
): { reach: Float32Array; peak: Float32Array } {
  const { left, right } = banksAlong(river, ford, rockPhase);
  const reach = new Float32Array(size * size);
  const peak = new Float32Array(size * size);
  for (let i = 0; i < reach.length; i++) {
    if (riverWater[i]) continue;
    const x = i % size;
    const y = Math.floor(i / size);
    let best = Infinity;
    let fall = 0;
    for (let k = 0; k < river.length; k++) {
      const p = river[k]!;
      const dx = x - p.x;
      const dy = y - p.y;
      const d = length2(dx, dy);
      // Strana bodu: kladný vektorový součin směru toku a polohy = vlevo.
      const q = river[Math.min(river.length - 1, k + 1)]!;
      const o = river[Math.max(0, k - 1)]!;
      const onLeft = (q.x - o.x) * dy - (q.y - o.y) * dx >= 0;
      const bank = onLeft ? left[k]! : right[k]!;
      const edge = d - (onLeft ? p.halfWidthLeft : p.halfWidthRight);
      const h = Math.max(0, edge - bank.floor) * bank.wall;
      if (h < best) {
        best = h;
        fall = bank.wall;
      }
    }
    reach[i] = best;
    peak[i] = fall;
  }
  return { reach, peak };
}

/**
 * Ostrožna v jádru smyčky nejblíž brodu, kde se vejde plošina `SPUR` se šíjí ven ze smyčky
 * (`spurFit` – souš, okraj mapy, rovina vsi, jiné ostrožny; místo celé za rovinou vsi má
 * přednost) a potok aspoň `SPUR.otherWaterCells` od plošiny; null = nevejde se nikde.
 */
function spurSpot(
  terrain: Terrain,
  ford: Cell,
  waterGap: number,
  sizes: readonly SpurSize[],
): { center: Cell; dir: Cell; size: SpurSize } | null {
  const V = MEANDER_SPUR;
  const waterDistance = distanceToMask(terrain.water, terrain.size);
  type Spot = Pick<SpurPlan, 'center' | 'dir' | 'halfLength' | 'halfWidth'>;
  const streamClear = (spur: Spot): boolean =>
    !terrain.stream.some((q) =>
      nearPlateau(spur, q, SPUR.otherWaterCells + Math.max(q.halfWidthLeft, q.halfWidthRight)),
    );
  // Ani tůňka mokřadu nebo prameniště na plošině (mezi body okraje, které hlídá `spurFit`).
  const { size, water } = terrain;
  const dry = (spur: Spot): boolean => {
    const reach = Math.ceil(Math.max(spur.halfLength ?? 0, SPUR.halfLength)) + 2;
    for (let y = spur.center.y - reach; y <= spur.center.y + reach; y++) {
      for (let x = spur.center.x - reach; x <= spur.center.x + reach; x++) {
        if (x < 0 || y < 0 || x >= size || y >= size || !water[y * size + x]) continue;
        if (nearPlateau(spur, { x, y }, 1)) return false;
      }
    }
    return true;
  };
  const cores = meanderCores(terrain, waterDistance)
    .map((core) => ({ core, d: length2(core.center.x - ford.x, core.center.y - ford.y) }))
    .sort((a, b) => a.d - b.d || b.core.score - a.core.score)
    .slice(0, V.tries);
  // Největší plošina první; napřed místo celé za rovinou vsi (plošina celá rovná), pak i kus
  // v kraji roviny vsi.
  for (const spurSize of sizes) {
    for (const allowed of [['full'], ['full', 'partial']]) {
      for (const { core } of cores) {
        for (const turn of V.turnDeg) {
          const dir = turned(core.dir, turn);
          const fit = spurFit(terrain, waterDistance, core.center, dir, waterGap, spurSize);
          if (!fit || !allowed.includes(fit)) continue;
          const spot = { center: core.center, dir, ...spurSize };
          if (!streamClear(spot) || !dry(spot)) continue;
          return { center: core.center, dir, size: spurSize };
        }
      }
    }
  }
  return null;
}

/** Směr natočený o `deg` stupňů. */
function turned(dir: Cell, deg: number): Cell {
  const a = (deg * Math.PI) / 180;
  const c = detCos(a);
  const s = detSin(a);
  return { x: dir.x * c - dir.y * s, y: dir.x * s + dir.y * c };
}

/** Rovina města podoby Krumlov – nejhlubší místo jádra a políčka roviny (1 = rovina). */
interface TownSpot {
  readonly center: Cell;
  readonly cells: Uint8Array;
  readonly count: number;
}

/**
 * Rovina města podoby Krumlov v jádru vedlejšího velkého ohybu: z nejhlubších jader meandrů mimo
 * ostrožnu a její šíji souš do `town.radiusCells` (souvislá od jádra, aspoň `waterGapCells` od vody,
 * na mapě, daleko od místa pro vesnici) bez tůněk; první s plochou aspoň `targetHa`, jinak
 * největší aspoň `minHa`. Null = nevejde se nikde.
 */
function townSpot(
  terrain: Terrain,
  waterDistance: Float32Array,
  riverWater: Uint8Array,
  spur: Pick<SpurPlan, 'center' | 'dir' | 'halfLength' | 'halfWidth'>,
): TownSpot | null {
  const T = MEANDER_SPUR.town;
  const { size, water, villageSite } = terrain;
  const cellHa = (CELL_SIZE_M * CELL_SIZE_M) / 10_000;
  const away = SPUR.neckLength + T.spurGapCells;
  const cores = meanderCores(terrain, waterDistance)
    .filter((core) => !nearPlateau(spur, core.center, away))
    .slice(0, T.tries);
  const R = T.radiusCells;
  let best: TownSpot | null = null;
  for (const { center } of cores) {
    // Ani tůňka mokřadu nebo prameniště v dosahu roviny.
    let pond = false;
    for (let y = center.y - R - 1; y <= center.y + R + 1 && !pond; y++) {
      for (let x = center.x - R - 1; x <= center.x + R + 1 && !pond; x++) {
        if (x < 0 || y < 0 || x >= size || y >= size) continue;
        const i = y * size + x;
        pond = water[i] === 1 && !riverWater[i];
      }
    }
    if (pond) continue;
    const cells = new Uint8Array(size * size);
    const stack = [center.y * size + center.x];
    let count = 0;
    while (stack.length > 0) {
      const i = stack.pop()!;
      if (cells[i]) continue;
      const x = i % size;
      const y = Math.floor(i / size);
      if (
        Math.min(x, y, size - 1 - x, size - 1 - y) < 2 ||
        water[i] ||
        waterDistance[i]! < T.waterGapCells ||
        length2(x - center.x, y - center.y) > R ||
        length2(x - villageSite.x, y - villageSite.y) < T.villageCells ||
        nearPlateau(spur, { x, y }, T.spurGapCells)
      ) {
        continue;
      }
      cells[i] = 1;
      count++;
      stack.push(i - 1, i + 1, i - size, i + size);
    }
    if (!best || count > best.count) best = { center, cells, count };
    if (count * cellHa >= T.targetHa) break;
  }
  return best && best.count * cellHa >= T.minHa ? best : null;
}

/**
 * Popis roviny města z upraveného terénu: obrys z 32 paprsků od středu (místa nejvýš `town.flatM`
 * od výšky roviny `level`) a plocha rovných políček roviny.
 */
function describeTown(terrain: Terrain, town: TownSpot, level: number, heightM: number): TownPlain {
  const { heights, size, water } = terrain;
  const T = MEANDER_SPUR.town;
  const outline: Cell[] = [];
  const RAYS = 32;
  for (let j = 0; j < RAYS; j++) {
    const a = (2 * Math.PI * j) / RAYS;
    const cx = detCos(a);
    const cy = detSin(a);
    let r = 0;
    for (; r < T.radiusCells + 2; r += 0.1) {
      const p = { x: town.center.x + cx * (r + 0.1), y: town.center.y + cy * (r + 0.1) };
      if (p.x < 0 || p.y < 0 || p.x > size - 1 || p.y > size - 1) break;
      if (water[Math.round(p.y) * size + Math.round(p.x)]) break;
      if (Math.abs(heightAt(heights, size, p) - level) > T.flatM) break;
    }
    outline.push({ x: town.center.x + cx * r, y: town.center.y + cy * r });
  }
  let flat = 0;
  for (let i = 0; i < town.cells.length; i++) {
    if (town.cells[i] && Math.abs(heights[i]! - level) <= T.flatM) flat++;
  }
  return {
    outline,
    center: { x: town.center.x, y: town.center.y },
    areaHa: flat * ((CELL_SIZE_M * CELL_SIZE_M) / 10_000),
    heightM,
  };
}

/** Bod osy řeky nejblíž bodu `c`. */
function nearestPoint(river: readonly StreamPoint[], c: Cell): StreamPoint {
  let best = river[0]!;
  for (const p of river) {
    if (length2(p.x - c.x, p.y - c.y) < length2(best.x - c.x, best.y - c.y)) best = p;
  }
  return best;
}

/**
 * Kolik jádra smyčky (0–1) zůstane bez zdvihu údolí – plošina a šíje do `from`, dál ke `reach`;
 * do stran končí `fade` políček za koncem přechodu (výchozí `coreFadeCells`).
 */
export function coreKeep(
  u: number,
  r: number,
  from: number,
  reach: number,
  fade: readonly [number, number] = MEANDER_SPUR.coreFadeCells,
): number {
  const [r0, r1] = fade;
  return (1 - smoothstep(from, reach, u)) * (1 - smoothstep(reach + r0, reach + r1, r));
}

/**
 * Výška hřebene ostrožny (m) ve vzdálenosti `u` podél osy: plošina `top` do nejdelšího poloměru
 * obrysu (`a` × (1 + `outlineShare`)), za ní sedlo šíje (`massif.saddleM`) a od konce šíje `from`
 * rampa k vrchovině – nejvýš `ridgeFallM` m na políčko
 * s náběhem `ridgeEaseCells` (vůz projede po hřebeni).
 */
export function ridgeAt(u: number, top: number, a: number, from: number): number {
  const M = MEANDER_SPUR.massif;
  // sedlo až za nejdelším poloměrem obrysu plošiny (`outlineShare`)
  const edge = a * (1 + M.outlineShare);
  if (u <= edge) return top;
  const s = Math.min(1, (u - edge) / (from + M.ridgeEaseCells / 2 - edge));
  const d = Math.max(0, u - from);
  const ease = M.ridgeEaseCells;
  const ramp = d < ease ? (M.ridgeFallM * d * d) / (2 * ease) : M.ridgeFallM * (d - ease / 2);
  // sedlo bez zlomu u okraje plošiny i u konce šíje (sin²)
  const dip = detSin(Math.PI * s);
  return top - M.saddleM * dip * dip + ramp;
}

/**
 * Hřeben za šíjí (Martin 1. 12. 2026: „pořád před šíjí vidím výraznou stěnu“): dokud v pásu
 * `ridgeProbeCells` od osy krajina sahá aspoň `ridgeProbeM` pod rampu (`ridgeAt` – vrchovina pod
 * stropem `throatCap`),
 * osa leží na rampě (hřeben, i když se k ose přiblíží svah údolí ramene – zvedne nejvýš o
 * `ridgeProbeM`); kde rampa skončí
 * (vrchovina je níž – vršek, rovina potoka, dno smyčky), hřeben dál klesá `forestFallM` m na
 * políčko, takže šíje neskončí srázem. Boky hřebene nejvýš převýšení / `ridgeSideFallM` políček,
 * k vodě do `bankCells`. Jen zvedá. Vrací konec rampy (políčka od středu podél osy). Mění terén
 * na místě.
 */
export function ridgeOut(
  terrain: Terrain,
  spot: { center: Cell; dir: Cell },
  ridge: { top: number; a: number; from: number },
  spurSide: Uint8Array,
): number {
  const M = MEANDER_SPUR.massif;
  const { top, a, from } = ridge;
  const { size, heights, water, villageSite } = terrain;
  const axes = (i: number): { u: number; v: number } => {
    const dx = (i % size) - spot.center.x;
    const dy = Math.floor(i / size) - spot.center.y;
    return { u: dx * spot.dir.x + dy * spot.dir.y, v: -dx * spot.dir.y + dy * spot.dir.x };
  };
  // Nejvyšší souš v pásu u osy po políčkách podél osy (od konce šíje).
  const first = Math.ceil(from);
  const near: number[] = [];
  for (let i = 0; i < heights.length; i++) {
    if (water[i] || !spurSide[i]) continue;
    const { u, v } = axes(i);
    const k = Math.round(u) - first;
    if (k < 0 || Math.abs(v) > M.ridgeProbeCells) continue;
    while (near.length <= k) near.push(-Infinity);
    near[k] = Math.max(near[k]!, heights[i]!);
  }
  let end = from;
  for (let k = 0; k < near.length; k++) {
    if (near[k]! < ridgeAt(first + k, top, a, from) - M.ridgeProbeM) break;
    end = first + k;
  }
  const endH = ridgeAt(end, top, a, from);
  const toWater = distanceToMask(water, size);
  const [k0, k1] = RIVER.villageKeep;
  const tilt = terrain.tilt ?? new Float32Array(size * size);
  terrain.tilt = tilt;
  for (let i = 0; i < heights.length; i++) {
    if (water[i] || !spurSide[i]) continue;
    const { u, v } = axes(i);
    if (u < from) continue;
    const h = heights[i]!;
    // na rampě zvedne nejvýš o `ridgeProbeM` (hřeben, ne násep nad roklí potoka)
    const rise =
      u <= end
        ? Math.min(ridgeAt(u, top, a, from) - h, M.ridgeProbeM)
        : // konec rampy: dál jen do `ridgeProbeM` (bez zlomu); šíje bez rampy klesá k dnu celá
          Math.min(endH - M.forestFallM * (u - end) - h, end > from ? M.ridgeProbeM : Infinity);
    if (rise <= 0) continue;
    const dv = Math.max(0, Math.abs(v) - SPUR.neckHalfWidth);
    const span = Math.max(
      (1.5 * rise) / M.maxFallM,
      Math.min(rise / M.ridgeSideFallM, dv + toWater[i]! - M.bankCells),
    );
    const t = Math.min(1, dv / Math.max(1e-6, span));
    const x = i % size;
    const y = Math.floor(i / size);
    const village = smoothstep(k0, k1, length2(x - villageSite.x, y - villageSite.y));
    const raise = rise * (1 - smoothstep(0, 1, t)) * village;
    heights[i] = h + raise;
    // úrodnost hřeben nevidí (jako zdvih údolí)
    tilt[i] = tilt[i]! + raise;
  }
  return end;
}

/**
 * Strop výšky v hrdle smyčky za šíjí (m): hřeben (`ridgeAt`) napříč celým jádrem smyčky (do
 * `halfWidth` od osy), dál do stran a zpět k plošině stoupá jako zalesněný bok masivu
 * (`forestFallM`) – vrchovina za šíjí klesne k hřebeni pozvolna, bez stěny přes hrdlo.
 */
export function throatCap(
  u: number,
  v: number,
  ridge: { top: number; a: number; from: number; halfWidth: number },
): number {
  const { top, a, from, halfWidth } = ridge;
  const side = Math.max(0, Math.abs(v) - halfWidth) + Math.max(0, from - u);
  return ridgeAt(Math.max(u, from), top, a, from) + MEANDER_SPUR.massif.forestFallM * side;
}

/** Plán masivu ostrožny: místo, výška plošiny, fáze vln obrysu a jádro smyčky (`coreKeep`). */
export interface MassifPlan {
  readonly center: Cell;
  readonly dir: Cell;
  readonly size: SpurSize;
  readonly top: number;
  readonly phases: readonly [number, number, number];
  readonly from: number;
  readonly reach: number;
  /**
   * Přechod čela ke straně šíje po úhlu kolem středu – kosinus úhlu od osy šíje (od, do) místo
   * pásu `rockFrontShare` poloosy podél osy; bok čela (mez převýšení / `forestFallM`) tak přejde
   * do boku strany šíje (bez meze, k vodě) postupně i daleko od plošiny. Pro soutok, kde strana
   * šíje sahá přes celý klín daleko od vody (jinak tam přímý schod napříč klínem – kolo 4 soutoku
   * 1. 12. 2026). Bez něj jako Skalní meandr.
   */
  readonly frontCos?: readonly [number, number];
  /** Konec jádra do stran (`coreKeep`) – bez něj `coreFadeCells`. */
  readonly coreFadeCells?: readonly [number, number];
}

/**
 * Masiv ostrožny v jádru smyčky (`MEANDER_SPUR.massif`): plošina s nepravidelným obrysem srovnaná
 * na `top`, hřbet šíje přes sedlo k vrchovině a boky hřbetu svahem až k vodě. Terén jádra jen
 * zvedne (plošinu i sníží), rovinu vsi ne, vodu nemění. Mění terén na místě.
 */
export function sculptMassif(
  terrain: Terrain,
  plan: MassifPlan,
  spurSide: Uint8Array,
  lift: Float32Array,
): void {
  const M = MEANDER_SPUR.massif;
  const { size, heights, water, villageSite } = terrain;
  const { center, dir, top, from, reach } = plan;
  const tilt = terrain.tilt ?? new Float32Array(size * size);
  terrain.tilt = tilt;
  const a = plan.size.halfLength ?? SPUR.halfLength;
  const b = plan.size.halfWidth ?? SPUR.halfWidth;
  const toWater = distanceToMask(water, size);
  const [k0, k1] = RIVER.villageKeep;
  const [w1, w2] = M.outlineWaves;
  const [p1, p2, p3] = plan.phases;
  /** Výška hřebene u `u` podél osy: plošina, za ní sedlo šíje a rampa k vrchovině. */
  const crestAt = (u: number): number => ridgeAt(u, top, a, from);
  const axes = (i: number): { u: number; v: number } => {
    const dx = (i % size) - center.x;
    const dy = Math.floor(i / size) - center.y;
    return { u: dx * dir.x + dy * dir.y, v: -dx * dir.y + dy * dir.x };
  };
  const plateau = new Uint8Array(size * size);
  const crest = new Uint8Array(size * size);
  for (let i = 0; i < heights.length; i++) {
    if (water[i] || !spurSide[i]) continue;
    const { u, v } = axes(i);
    const theta = detAtan2(v / b, u / a);
    const limit =
      1 + M.outlineShare * (0.55 * detSin(w1 * theta + p1) + 0.45 * detSin(w2 * theta + p2));
    if (length2(u / a, v / b) <= limit && toWater[i]! >= M.waterGapCells) {
      plateau[i] = 1;
      crest[i] = 1;
    } else if (u > 0 && u <= reach && Math.abs(v) <= SPUR.neckHalfWidth) {
      crest[i] = 1;
    }
  }
  const toCrest = distanceToMask(crest, size);
  for (let i = 0; i < heights.length; i++) {
    if (water[i] || !spurSide[i]) continue;
    const x = i % size;
    const y = Math.floor(i / size);
    const village = smoothstep(k0, k1, length2(x - villageSite.x, y - villageSite.y));
    const h = heights[i]!;
    if (plateau[i]) {
      heights[i] = h + (top - h) * village;
      continue;
    }
    const { u, v } = axes(i);
    const r = length2(x - center.x, y - center.y);
    const keep = coreKeep(u, r, from, reach, plan.coreFadeCells) * village;
    // Tvar masivu z krajiny bez zdvihu údolí – v přechodu k šíji (`keep` < 1) se k zdvihu přičte
    // jen jeho díl (jinak by se zdvih i masiv zeslabily dvakrát a hřeben by za šíjí poklesl).
    const base = h - lift[i]!;
    const rise = crestAt(u) - base;
    if (keep <= 0 || rise <= 0) continue;
    // svah přes nejvýš převýšení / `forestFallM`, na skalních úsecích přední poloviny strměji
    const front = plan.frontCos
      ? 1 - smoothstep(plan.frontCos[0], plan.frontCos[1], u / Math.max(r, a))
      : 1 - smoothstep(0, M.rockFrontShare * a, u);
    const wave = detSin(M.rockWaves * detAtan2(v / b, u / a) + p3);
    const dp = toCrest[i]!;
    // nejstrměji `maxFallM` – skalní čelo dá až scéna na stěně (`CLIFF_WALLS.massif`)
    const steepest = (1.5 * rise) / M.maxFallM;
    const toFoot = dp + toWater[i]! - M.bankCells;
    // skalní úsek jen nad vodou – pata skalního svahu nejvýš `rockWaterCells` od vody
    const rockFoot = toFoot - (rise / M.forestFallM) * (1 - M.rockShare);
    const rock =
      smoothstep(M.rockWave[0], M.rockWave[1], wave) *
      front *
      (1 - smoothstep(M.rockWaterCells[0], M.rockWaterCells[1], rockFoot));
    const fall = (span: number): number =>
      1 - smoothstep(0, 1, Math.min(1, dp / Math.max(1e-6, span)));
    let span: number;
    let shape: number;
    if (plan.frontCos) {
      // bok čela (mez) a bok strany šíje (k vodě) smíchané po úhlu – bez zlomu i daleko od plošiny
      const bounded = Math.max(
        steepest,
        Math.min((rise / M.forestFallM) * (1 - M.rockShare * rock), toFoot),
      );
      span = Math.max(steepest, toFoot);
      shape = front * fall(bounded) + (1 - front) * fall(span);
    } else {
      // strana šíje bez meze – boky šíje klesají k ramenům řeky jako svahy údolí
      const longest =
        front > 0 ? ((rise / M.forestFallM) * (1 - M.rockShare * rock)) / front : Infinity;
      span = Math.max(steepest, Math.min(longest, toFoot));
      shape = fall(span);
    }
    const raise = rise * shape * keep;
    if (raise <= 0) continue;
    heights[i] = h + raise;
    // mírný svah k šíji úrodnost vidí jako dno smyčky (náběh – `Terrain.tilt`), strmé boky jako svah
    const gentle = 1 - smoothstep(M.gentleFallM[0], M.gentleFallM[1], rise / Math.max(1, span));
    tilt[i] = tilt[i]! + raise * (1 - front) * gentle;
  }
}

/**
 * Skalní meandr na kostře (mapa se zaklesnutými meandry a jediným brodem –
 * `SkeletonTerrainOptions.incised`): ostrožna v jádru smyčky nejblíž brodu (`spurSpot`), údolí
 * řeky zaříznuté do vrchoviny `valleyDepthM` (`valleyReach` / `valleyRise` – zalesněné esovky,
 * vnější břehy ohybů strmější se skalními výchozy, vnitřní mírné s loukami, u brodu mírné),
 * rovina kolem potoka na původní výšce (`plain`), jádro smyčky s ostrožnou a rovina vsi beze
 * zlomu. Ostrožna `SPUR` druhu `meander-spur` `heightM` nad hladinou řeky, čela skalní
 * (`faceFallM`). Stoupnutí krajiny jde do `Terrain.tilt` jako u soutoku (úrodnost vidí strmé
 * stěny údolí jako svah, mírné svahy údolí a vrchovinu jako původní krajinu). Podoba z pásu meandrů
 * (`Terrain.incisedForm`): Loket – větší plošina (`loket`), Krumlov – i rovina města v jádru
 * vedlejšího velkého ohybu (`townSpot`, `Promontory.town`). Mění terén na místě; když se ostrožna
 * nebo rovina města nevejde (nebo se pás meandrů nevešel), vrací terén beze změny (pokus neprojde
 * kontrolou typu).
 */
export function addMeanderSpur(terrain: Terrain, seed: number): Terrain {
  const river = terrain.rivers?.[0];
  const form = terrain.incisedForm;
  if (!river || river.length < 2 || terrain.stream.length < 2 || !form) return terrain;
  const ford = singleFordPoint(river);
  if (!ford) return terrain;
  const V = MEANDER_SPUR;
  const random = createRandom(seed);
  const depthM = V.valleyDepthM[0] + (V.valleyDepthM[1] - V.valleyDepthM[0]) * random.next();
  const topM = Math.min(V.heightM[1], depthM - V.belowUplandM);
  const heightM = V.heightM[0] + (topM - V.heightM[0]) * random.next();
  const townM = V.town.heightM[0] + (V.town.heightM[1] - V.town.heightM[0]) * random.next();
  const waterGap = SPUR.bankGap + Math.max(0, heightM - V.bankWallM) / V.faceFallM;
  const sizes: SpurSize[] =
    form === 'loket'
      ? V.loket.shrink.map((k) => ({
          halfLength: V.loket.halfLength * k,
          halfWidth: V.loket.halfWidth * k,
        }))
      : [{}];
  const spot = spurSpot(terrain, ford, waterGap, sizes);
  if (!spot) return terrain;
  const { size, heights, water, villageSite } = terrain;

  // Voda řeky (bez potoka a tůněk) – strana řeky s ostrožnou.
  const axis = new Uint8Array(size * size);
  let half = 0;
  for (const p of river) {
    axis[Math.round(p.y) * size + Math.round(p.x)] = 1;
    half = Math.max(half, p.halfWidthLeft, p.halfWidthRight);
  }
  const toAxis = distanceToMask(axis, size);
  const riverWater = Uint8Array.from(water, (w, i) => (w && toAxis[i]! <= half + 1.5 ? 1 : 0));
  const town =
    form === 'krumlov'
      ? townSpot(terrain, distanceToMask(water, size), riverWater, {
          center: spot.center,
          dir: spot.dir,
          ...spot.size,
        })
      : null;
  if (form === 'krumlov' && !town) return terrain;
  const spurSide = landRegion(riverWater, size, spot.center);
  const streamAxis = new Uint8Array(size * size);
  for (const p of terrain.stream) streamAxis[Math.round(p.y) * size + Math.round(p.x)] = 1;
  const streamDistance = distanceToMask(streamAxis, size);

  // Fáze vln obrysu a skalních úseků masivu (pořadí losu jako dřív), pak fáze výchozů na
  // nárazovém břehu.
  const phases = [0, 0, 0].map(() => 2 * Math.PI * random.next()) as [number, number, number];
  const valley = valleyReach(size, riverWater, river, ford, 2 * Math.PI * random.next());
  const steep = valley.reach.map((q) => valleyRise(depthM, q));
  const P = V.plain;
  const reference = nearestPoint(river, spot.center);
  const top = reference.level + heightM;
  const spurA = spot.size.halfLength ?? SPUR.halfLength;
  const from = spurA + SPUR.neckLength;
  const reach = from + V.neckBlendCells;
  // Hrdlo smyčky za šíjí: celé jádro smyčky (`coreKeep` do `reach + 10` od středu) pod hřebenem.
  const ridge = {
    top,
    a: spurA,
    from,
    halfWidth: Math.sqrt(
      Math.max(0, (reach + V.coreFadeCells[1]) * (reach + V.coreFadeCells[1]) - from * from),
    ),
  };
  const lift = new Float32Array(size * size);
  // Zdvih bez stropu hrdla – úrodnost vidí hrdlo pod hřebenem jako krajinu před snížením.
  const uncapped = new Float32Array(size * size);
  // Svah od roviny potoka k vrchovině – krajina stoupá jako celek (úrodnost ho nepočítá).
  const broad = new Uint8Array(size * size);
  for (let i = 0; i < lift.length; i++) {
    if (riverWater[i]) continue;
    const x = i % size;
    const y = Math.floor(i / size);
    const u = (x - spot.center.x) * spot.dir.x + (y - spot.center.y) * spot.dir.y;
    const r = length2(x - spot.center.x, y - spot.center.y);
    // Rovina potoka; na straně ostrožny ji osa ostrožny se šíjí drží na vrchovině (jen úzké dno).
    let plain = P.wallFallM * Math.max(0, streamDistance[i]! - P.floorCells);
    if (spurSide[i]) {
      const along = Math.max(0, Math.min(reach, u));
      const axis = length2(
        x - spot.center.x - spot.dir.x * along,
        y - spot.center.y - spot.dir.y * along,
      );
      const guard = depthM - P.wallFallM * Math.max(0, axis - P.guardCells);
      plain = Math.min(
        Math.max(plain, guard),
        P.wallFallM * Math.max(0, streamDistance[i]! - P.narrowCells),
      );
    }
    if (plain < steep[i]!) broad[i] = 1;
    let l = Math.min(steep[i]!, plain);
    if (spurSide[i]) {
      // Za šíjí nejvýš po hřeben (`throatCap`), jádro smyčky s ostrožnou zůstane dole (tvar dá
      // masiv), k šíji plynule.
      const v = -(x - spot.center.x) * spot.dir.y + (y - spot.center.y) * spot.dir.x;
      uncapped[i] = l;
      l = Math.min(l, Math.max(0, throatCap(u, v, ridge) - heights[i]!));
      l *= 1 - coreKeep(u, r, from, reach);
    }
    lift[i] = l;
  }
  // Rovina vsi zůstane na stoupnutí u vsi do `RIVER.villageKeep[0]`, dál se krajina k vrchovině
  // zvedne (i k dnu sníží) esovkou svahu roviny potoka – ves v zátoce bez prstence srázu; údolí
  // řeky zůstane, jeho svah jen do výšky roviny vsi (kratší, rovina vsi rovná až k hraně svahu).
  const atVillage = lift[villageSite.y * size + villageSite.x]!;
  const [k0, k1] = RIVER.villageKeep;
  for (let i = 0; i < lift.length; i++) {
    if (riverWater[i]) continue;
    const x = i % size;
    const y = Math.floor(i / size);
    const out = Math.max(0, length2(x - villageSite.x, y - villageSite.y) - k0) * P.wallFallM;
    const d = lift[i]! - atVillage;
    const bay = atVillage + Math.sign(d) * Math.min(Math.abs(d), out);
    lift[i] = Math.min(bay, valleyRise(Math.min(depthM, bay), valley.reach[i]!));
  }

  // Krumlov: rovina města na výšce `townM` nad řekou, od okraje svah k vodě i k úbočí – krajina
  // nad rovinou se jí přizpůsobí (nejvýš rovina + svah), nižší břeh u vody zůstane. Úrodnost vidí
  // rovinu jako rovinu (náplavová terasa), ne původní svahy.
  const townLevel = town ? nearestPoint(river, town.center).level + townM : 0;
  if (town) {
    const T = V.town;
    const reach = Math.ceil(T.radiusCells + depthM / T.wallFallM) + 2;
    const fromTown = distanceToMask(town.cells, size);
    for (let y = town.center.y - reach; y <= town.center.y + reach; y++) {
      for (let x = town.center.x - reach; x <= town.center.x + reach; x++) {
        if (x < 0 || y < 0 || x >= size || y >= size) continue;
        const i = y * size + x;
        if (water[i]) continue;
        const outside = fromTown[i]!;
        const now = heights[i]! + lift[i]!;
        const shaped = outside === 0 ? townLevel : Math.min(now, townLevel + T.wallFallM * outside);
        if (shaped === now) continue;
        const keep = smoothstep(k0, k1, length2(x - villageSite.x, y - villageSite.y));
        lift[i] = lift[i]! + (shaped - now) * keep;
      }
    }
  }

  // Potok s vodou stoupne s údolím – hladina nikdy nestoupá po proudu.
  const streamLift: number[] = [];
  terrain.stream.forEach((p, k) => {
    const own = lift[Math.round(p.y) * size + Math.round(p.x)]!;
    const prev = k > 0 ? terrain.stream[k - 1]!.level + streamLift[k - 1]! : Infinity;
    streamLift.push(Math.max(0, Math.min(own, prev - p.level)));
  });
  // Bez vodopádu u ústí: od ústí proti proudu hladina stoupá nejvýš `streamDropM` na políčko –
  // potok se do svahu údolí zařízne.
  for (let k = terrain.stream.length - 2; k >= 0; k--) {
    const p = terrain.stream[k]!;
    const q = terrain.stream[k + 1]!;
    const run = Math.max(0.5, length2(q.x - p.x, q.y - p.y));
    const cap = q.level + streamLift[k + 1]! + V.streamDropM * run - p.level;
    streamLift[k] = Math.max(0, Math.min(streamLift[k]!, cap));
  }
  for (let i = 0; i < lift.length; i++) {
    if (!water[i] || riverWater[i] || streamDistance[i]! > 4) continue;
    const x = i % size;
    const y = Math.floor(i / size);
    let best = Infinity;
    let at = 0;
    terrain.stream.forEach((p, k) => {
      const d = length2(p.x - x, p.y - y);
      if (d < best) {
        best = d;
        at = k;
      }
    });
    lift[i] = streamLift[at]!;
  }
  terrain.stream = terrain.stream.map((p, k) => ({ ...p, level: p.level + streamLift[k]! }));

  const tilt = terrain.tilt ?? new Float32Array(size * size);
  for (let i = 0; i < heights.length; i++) {
    const l = lift[i]!;
    if (l === 0) continue;
    heights[i] = heights[i]! + l;
    // Úrodnost vidí krajinu bez stoupnutí, stěnu údolí řeky jako svah (hřbítek výšky
    // min(l, hloubka − l)), mírný svah od roviny potoka k vrchovině jako náběh průsmyku – vůbec;
    // rovinu města (Krumlov) vidí jako rovinu (snížení tilt nemění).
    // Hrdlo snížené stropem (`throatCap`) vidí jako krajinu bez snížení – hřbítek nezdviženého svahu.
    // Mírný svah údolí (průměr 2/3 nejprudšího do `massif.gentleFallM`) úrodnost nevidí – jako
    // mírný svah masivu k šíji; strmější (skalní výchozy) jako hřbítek.
    const steepness = smoothstep(
      V.massif.gentleFallM[0],
      V.massif.gentleFallM[1],
      (2 / 3) * valley.peak[i]!,
    );
    const hump =
      Math.min(Math.max(l, uncapped[i]!), depthM - Math.max(l, uncapped[i]!)) * steepness;
    tilt[i] = tilt[i]! + (broad[i] ? l : Math.max(0, l - Math.max(0, hump)));
  }
  terrain.tilt = tilt;

  sculptMassif(terrain, { ...spot, top, phases, from, reach }, spurSide, lift);
  ridgeOut(terrain, spot, ridge, spurSide);
  addSkeletonSpur(terrain, {
    kind: 'meander-spur',
    center: spot.center,
    dir: spot.dir,
    top,
    reference: reference.level,
    faceFallM: V.faceFallM,
    sculpted: true,
    ...spot.size,
  });
  // Podoba a rovina města do popisu ostrožny (poslední – právě přidaná).
  const promontories = terrain.promontories!;
  const spur = promontories.at(-1)!;
  promontories[promontories.length - 1] = {
    ...spur,
    form,
    ...(town ? { town: describeTown(terrain, town, townLevel, townM) } : {}),
  };
  return terrain;
}
