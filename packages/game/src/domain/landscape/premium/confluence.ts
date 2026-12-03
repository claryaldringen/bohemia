import { detCos, detSin, length2, smoothstep } from '../det-math';
import { distanceToMask, MinHeap } from '../grid';
import { createRandom } from '../random';
import type { Terrain } from '../terrain';
import { BANK_REACH_M, watersCenterline } from '../stream-geometry';
import {
  CELL_SIZE_M,
  SURFACE_CODES,
  type Landscape,
  type Promontory,
  type StreamPoint,
} from '../types';
import { coreKeep, MEANDER_SPUR, ridgeOut, sculptMassif, throatCap } from './meander-spur';
import {
  addSkeletonSpur,
  CONFLUENCE,
  directionAlong,
  landRegion,
  SPUR,
  spurFit,
  type SpurSize,
} from './river';

// Soutok dvou toků na kostře (premium-landscapes.md – Soutok dvou toků, Martin 1. 12. 2026: „Hele
// představuju si to podobně jako soutok Berounky s Vltavou, Sázavy s Vltavou nebo jako Nižbor -
// aby nad soutokem byla nějaká ostrožna, ale i dost krajiny na hospodaření“): řeka kostry a přítok
// (potok mapy rozšířený na menší řeku – `SkeletonTerrainOptions.tributary`) tečou údolími
// zaříznutými do mírně zvlněné vrchoviny; u soutoku se obě údolí rozšíří do roviny s loukami,
// proti proudu se zúží. V klínu mezi toky nad soutokem ostrožna – masiv jako u Skalního meandru
// (`sculptMassif`: zalesněné boky, skála jen kde řeka podemílá, šíje hřbetem pozvolna do
// vrchoviny – `ridgeOut`). Čísla jsou návrh Clauda, doladí je měření.

type Cell = { x: number; y: number };

/** Údolí a vrchovina soutoku (návrh Clauda, 1. 12. 2026). */
export const SKELETON_CONFLUENCE = {
  /** Vrchovina nad plošinou ostrožny (m) – za šíjí hřbet stoupá k ní (`ridgeAt`). */
  uplandAboveM: [0, 12],
  /**
   * Dno údolí od okraje vody (políčka, na každé straně): u soutoku rovina s loukami `plainCells`
   * (s vodou ≈ 300–500 m napříč), proti proudu `narrowCells` (≈ 100–200 m). Rovina plně do
   * `plainRadiusCells[0]` od soutoku, zúží se do `plainRadiusCells[1]`.
   */
  plainCells: [10, 17],
  narrowCells: [3, 6],
  plainRadiusCells: [24, 46],
  /**
   * Rovina u soutoku klesne k hladině + `plainAboveM` (m) – plně do `plainFootCells[0]` před
   * okrajem dna, plynule do `plainFootCells[1]` za ním (pata svahu údolí): okraj roviny pozvolný,
   * ne terasa se svahem (kolo 2 soutoku 1. 12. 2026 – dřív 8 políček před okrajem dna, svah
   * u kraje roviny bral úrodnost).
   */
  plainAboveM: 1.5,
  plainFootCells: [2, 20],
  /**
   * Svah údolí – esovka (smoothstep) od dna po vrchovinu, nejprudší uprostřed (m na políčko,
   * 0,2 m/m, průměr 2/3) – zalesněný, bez skalních ploch: scéna kreslí výšky ×3, svah nad ≈ 3,7 m
   * na políčko (≈ 37° ve scéně) kreslí s boční texturou jako sráz, nad ≈ 6 m jako skálu (kolo 2
   * soutoku 1. 12. 2026 – dřív 5 m, na svazích tmavé skalní plochy; 2. 12. 2026 – dřív 3,5,
   * Martin: „česká údolí nebývají tak strmé kaňony“ – se zvlněnou vrchovinou místy nad 0,3 m/m).
   */
  wallFallM: 3,
  /** Rovina vsi – dno údolí do tolika políček od vsi (≈ 300 m), dál svah údolí. */
  villageFloorCells: 20,
  /** Přítok – menší řeka: šířka u ústí aspoň tento díl šířky řeky kostry v soutoku. */
  tributaryShare: 0.6,
  /**
   * Odstup plošiny od vody: bok ostrožny k vodě průměrně nejvýš `flankFallM` m na políčko – jako
   * zalesněný bok masivu (`MEANDER_SPUR.massif.forestFallM`, nejprudší místo 1,5× ≈ 5,3); skála
   * jen na skalních čelech masivu, ne souvislá stěna nad řekou (kolo 2 soutoku 1. 12. 2026 – dřív
   * odstup čela Skalního meandru `confluenceGap`, celý bok nad řekou skála).
   */
  flankFallM: 3.5,
  /**
   * Když se plošina s odstupem pro svou výšku do klínu nevejde, zkusí se o tolik metrů nižší
   * (menší odstup), nejníž `CONFLUENCE.heightM[0]` – výška zůstane v rozmezí 30–80 m (Martin
   * 29. 11. 2026), ubude pokusů.
   */
  lowerStepM: 10,
  /**
   * Osa ostrožny natočená od osy klínu o tolik stupňů –
   * z těch, kde se plošina vejde, ta, která má `backCells` za koncem šíje nejdál od toků (hřbet
   * stoupá do vrchoviny, ne do údolí); napřed jen místa, kde je tam vrchovina – aspoň
   * `backRoomCells` od toků a mimo rovinu vsi.
   */
  backCells: 10,
  backRoomCells: 12,
  turnDeg: [0, 15, -15, 30, -30],
  /**
   * Plošina různě velká (Martin 1. 12. 2026: „Také by plošina měla být různě velká - někdy se na
   * ní vejde celé hradiště, jindy jen malý hrad.“; čísla návrh Clauda): plocha ze seedu
   * rovnoměrně mezi `plateauHa` (≈ 1 ha malý hrad – ≈ 130 × 100 m, ≈ 12 ha celé hradiště
   * s předhradím – ≈ 440 × 350 m; Loket má 13–17 ha), elipsa v poměru stran `SPUR` (obrys dál
   * nepravidelný – `sculptMassif`). Kontrola typu: změřená plošina aspoň `plateauMinShare` plochy
   * podle losu (obrys ± 15 %).
   */
  plateauHa: [1, 12],
  plateauMinShare: 0.8,
  /**
   * Když se plošina podle losu do klínu nevejde ani nejníž (`lowerStepM`), zkusí se menší –
   * o tento díl plochy, nejméně `plateauHa[0]` (ubude pokusů; velká plošina se vejde jen
   * do širokého klínu).
   */
  plateauShrink: 0.75,
  /**
   * Kontrola typu – vůz od vsi na plošinu (Martin 1. 12. 2026: „Ano.“ – na otázku, jestli se
   * vozem od vsi na plošinu dostaneš): cesta po krocích na políčko vzdálené dvě políčka (16
   * směrů), každý krok změřený jako osa v `axisCartCheck` (vozová síť vsi, wagons.md) – výšky
   * bilineárně v bodech mřížky pěšin (`cartGridPerCell` bodů na políčko), kusy dlouhé dvě buňky
   * mřížky se sklonem nejvýš `cartMaxGrade`; voda jen brodem – mělčinou řeky nebo přítoku
   * (osa vody aspoň `cartFordShallow` mělká). Čísla jsou stejná jako `CART_ROUTES.maxGrade`,
   * `PATH_GRID_PER_TILE` a brod pěšin (`village/paths/terrain.ts`) – krajina na vsi nezávisí,
   * shodu hlídá test.
   */
  cartMaxGrade: 0.1,
  cartGridPerCell: 4,
  cartFordShallow: 0.55,
  /**
   * Masiv ostrožny bez schodu (kolo 4 soutoku 1. 12. 2026 – seed 58: schod 30–45 m na jediném
   * políčku v lese u okraje mapy; Martin: „pokud je tam takovýhle sráz, měly by tam být skály“):
   * bok čela (nejvýš přes převýšení / `forestFallM`) přejde do boku strany šíje (až k vodě)
   * po úhlu kolem středu plošiny – kosinus úhlu od osy šíje od–do (`MassifPlan.frontCos`), ne
   * v pásu podél osy jako u Skalního meandru (strana šíje tu sahá přes celý klín daleko od vody).
   */
  frontCos: [-0.5, 0.8],
} as const;

/** Směr natočený o `deg` stupňů. */
function turned(dir: Cell, deg: number): Cell {
  const a = (deg * Math.PI) / 180;
  const c = detCos(a);
  const s = detSin(a);
  return { x: dir.x * c - dir.y * s, y: dir.x * s + dir.y * c };
}

/** Kandidát na ostrožnu – střed a osa od čela k šíji (k vrchovině). */
type Spot = { center: Cell; dir: Cell };

/**
 * Ostrožna z kandidátů (seřazených od nejlepšího): první, kde se plošina vejde (`spurFit` – aspoň
 * `gap` od vody, místo celé za rovinou vsi má přednost); osa natočená o `turnDeg` – z natočení to,
 * které má `backCells` za koncem šíje nejdál od toků (hřbet stoupá do vrchoviny, ne do údolí).
 * Napřed jen místa, kde je za šíjí vrchovina – aspoň `backRoomCells` od toků a mimo rovinu vsi.
 * null = nevejde se.
 */
function spotAmong(
  terrain: Terrain,
  waterDistance: Float32Array,
  toFlow: Float32Array,
  gap: number,
  candidates: readonly Spot[],
  spurSize: Required<SpurSize>,
): Spot | null {
  const { size, villageSite } = terrain;
  const C = SKELETON_CONFLUENCE;
  const back = spurSize.halfLength + SPUR.neckLength + C.backCells;
  // Za šíjí co nejdál od toků (vrchovina, ne údolí ani okraj mapy).
  const behind = (center: Cell, dir: Cell): number => {
    const x = Math.round(center.x + dir.x * back);
    const y = Math.round(center.y + dir.y * back);
    return x < 0 || y < 0 || x >= size || y >= size ? -1 : toFlow[y * size + x]!;
  };
  const upland = (center: Cell, dir: Cell): boolean => {
    if (behind(center, dir) < C.backRoomCells) return false;
    // Hřbet od šíje k vrchovině nevede přes rovinu vsi.
    for (let u = spurSize.halfLength; u <= back; u += 2) {
      const x = center.x + dir.x * u;
      const y = center.y + dir.y * u;
      if (
        length2(x - villageSite.x, y - villageSite.y) <
        C.villageFloorCells + C.backRoomCells / 2
      ) {
        return false;
      }
    }
    return true;
  };
  for (const needUpland of [true, false]) {
    for (const allowed of [['full'], ['full', 'partial']]) {
      for (const { center, dir: axis } of candidates) {
        let best: (Spot & { room: number }) | null = null;
        for (const turn of C.turnDeg) {
          const dir = turned(axis, turn);
          if (needUpland && !upland(center, dir)) continue;
          const fit = spurFit(terrain, waterDistance, center, dir, gap, spurSize);
          if (!fit || !allowed.includes(fit)) continue;
          const room = behind(center, dir);
          if (!best || room > best.room) best = { center, dir, room };
        }
        if (best) return { center: best.center, dir: best.dir };
      }
    }
  }
  return null;
}

/**
 * Kandidáti v klínu mezi toky nad soutokem `j` (osa klínu `wedge`): políčka souše klínu (strana
 * obou toků s osou klínu) nejvýš `CONFLUENCE.maxCells` od soutoku, aspoň `gap` + poloosa plošiny
 * od vody, nejbližší soutoku první; osa ostrožny od soutoku (šíje do klínu). Nejen na ose klínu –
 * v širokém klínu se plošina vejde i blíž jednomu z toků (kolo 2 soutoku 1. 12. 2026, méně pokusů).
 */
function wedgeCandidates(
  terrain: Terrain,
  flow: Uint8Array,
  toFlow: Float32Array,
  waterDistance: Float32Array,
  j: Cell,
  wedge: Cell,
  gap: number,
  halfWidth: number,
): Spot[] {
  const { size } = terrain;
  const reach = CONFLUENCE.maxCells;
  let start: Cell | null = null;
  for (let t = 1; t <= reach && !start; t++) {
    const x = Math.round(j.x + wedge.x * t);
    const y = Math.round(j.y + wedge.y * t);
    if (x < 0 || y < 0 || x >= size || y >= size) break;
    if (!flow[y * size + x] && toFlow[y * size + x]! >= 1) start = { x, y };
  }
  if (!start) return [];
  const region = landRegion(flow, size, start);
  const candidates: (Spot & { d: number })[] = [];
  for (let y = Math.max(0, Math.floor(j.y - reach)); y <= Math.min(size - 1, j.y + reach); y++) {
    for (let x = Math.max(0, Math.floor(j.x - reach)); x <= Math.min(size - 1, j.x + reach); x++) {
      const i = y * size + x;
      const d = length2(x - j.x, y - j.y);
      if (!region[i] || d > reach || waterDistance[i]! < gap + halfWidth) continue;
      candidates.push({ center: { x, y }, dir: { x: (x - j.x) / d, y: (y - j.y) / d }, d });
    }
  }
  return candidates.sort((p, q) => p.d - q.d).map(({ center, dir }) => ({ center, dir }));
}

/** Voda toků (řeka kostry a přítok) – bez tůněk mokřadů. */
function flowWaterOf(terrain: Terrain, courses: readonly (readonly StreamPoint[])[]): Uint8Array {
  const { size, water } = terrain;
  const flow = new Uint8Array(size * size);
  for (const course of courses) {
    const axis = new Uint8Array(size * size);
    let half = 0;
    for (const p of course) {
      axis[Math.round(p.y) * size + Math.round(p.x)] = 1;
      half = Math.max(half, p.halfWidthLeft, p.halfWidthRight);
    }
    const toAxis = distanceToMask(axis, size);
    for (let i = 0; i < flow.length; i++) if (water[i] && toAxis[i]! <= half + 1.5) flow[i] = 1;
  }
  return flow;
}

/**
 * Soutok na kostře: přítok (potok mapy) už ústí do řeky kostry. Krajina stoupne na vrchovinu
 * (`heightM` + `uplandAboveM` nad hladinou řeky v soutoku), řeka i přítok tečou údolími se dnem
 * široké u soutoku (`plainCells`) a úzkým proti proudu (`narrowCells`), svahy `wallFallM`. V klínu
 * mezi toky nad soutokem (nejdřív proti proudu řeky, jinak po proudu) ostrožna – masiv
 * s plošinou různé velikosti (`plateauHa` – los ze seedu, plocha v `Promontory.targetHa`)
 * `CONFLUENCE.heightM` nad řekou a šíjí hřbetem k vrchovině; jádro klínu kolem
 * ostrožny zdvih údolí nedostane (tvar dá masiv), hrdlo za šíjí nejvýš po hřbet (`throatCap`).
 * Rovina vsi se zvedne celá o stoupnutí u vsi. Stoupnutí krajiny jde do `Terrain.tilt` (úrodnost
 * vidí svahy údolí jako svah, vrchovinu jako původní krajinu). Vodu nemění. Mění terén na místě;
 * když se ostrožna nevejde, vrací terén beze změny (pokus neprojde kontrolou typu).
 */
export function addSkeletonConfluence(terrain: Terrain, seed: number): Terrain {
  const river = terrain.rivers?.[0];
  const stream = terrain.stream;
  if (!river || river.length < 2 || stream.length < 2) return terrain;
  const C = SKELETON_CONFLUENCE;
  const random = createRandom(seed);
  const drawnM =
    CONFLUENCE.heightM[0] + (CONFLUENCE.heightM[1] - CONFLUENCE.heightM[0]) * random.next();
  const uplandM = C.uplandAboveM[0] + (C.uplandAboveM[1] - C.uplandAboveM[0]) * random.next();
  const plainCells = C.plainCells[0] + (C.plainCells[1] - C.plainCells[0]) * random.next();
  const narrowCells = C.narrowCells[0] + (C.narrowCells[1] - C.narrowCells[0]) * random.next();
  const phases = [0, 0, 0].map(() => 2 * Math.PI * random.next()) as [number, number, number];
  const drawnHa = C.plateauHa[0] + (C.plateauHa[1] - C.plateauHa[0]) * random.next();
  const { size, heights, water, villageSite } = terrain;
  const mouth = stream.length - 1;
  const j = stream[mouth]!;
  let junction = 0;
  river.forEach((p, k) => {
    if (
      length2(p.x - j.x, p.y - j.y) < length2(river[junction]!.x - j.x, river[junction]!.y - j.y)
    ) {
      junction = k;
    }
  });
  const waterDistance = distanceToMask(water, size);
  const flow = flowWaterOf(terrain, [river, stream]);
  const toFlow = distanceToMask(flow, size);
  const up = directionAlong(stream, mouth, -8);
  const wedgeSpot = (along: Cell, gap: number, spurSize: Required<SpurSize>): Spot | null => {
    const bisector = { x: up.x + along.x, y: up.y + along.y };
    const length = length2(bisector.x, bisector.y);
    if (length < 0.2) return null;
    const wedge = { x: bisector.x / length, y: bisector.y / length };
    const candidates = wedgeCandidates(
      terrain,
      flow,
      toFlow,
      waterDistance,
      j,
      wedge,
      gap,
      spurSize.halfWidth,
    );
    return spotAmong(terrain, waterDistance, toFlow, gap, candidates, spurSize);
  };
  // Klín proti proudu řeky (nad soutokem), jinak po proudu.
  const inWedge = (gap: number, spurSize: Required<SpurSize>): Spot | null =>
    wedgeSpot(directionAlong(river, junction, -8), gap, spurSize) ??
    wedgeSpot(directionAlong(river, junction, 8), gap, spurSize);
  // Plošina tak daleko od vody, aby bok k vodě byl zalesněný svah (`flankFallM`); když se do klínu
  // nevejde, zkusí se nižší plošina (`lowerStepM`) s menším odstupem, nakonec menší plošina
  // (`plateauShrink`).
  let targetHa = drawnHa;
  let spurSize = plateauSize(targetHa);
  let heightM = drawnM;
  let spot: Spot | null = null;
  for (;;) {
    const gap = SPUR.bankGap + heightM / C.flankFallM;
    spot = inWedge(gap, spurSize);
    if (spot) break;
    if (heightM > CONFLUENCE.heightM[0]) {
      heightM = Math.max(CONFLUENCE.heightM[0], heightM - C.lowerStepM);
      continue;
    }
    if (targetHa <= C.plateauHa[0]) break;
    targetHa = Math.max(C.plateauHa[0], targetHa * C.plateauShrink);
    spurSize = plateauSize(targetHa);
    heightM = drawnM;
  }
  if (!spot) return terrain;
  const depthM = heightM + uplandM;

  const spurSide = landRegion(flow, size, spot.center);
  const reference = river[junction]!.level;
  const top = reference + heightM;
  const a = spurSize.halfLength;
  const from = a + SPUR.neckLength;
  const reach = from + MEANDER_SPUR.neckBlendCells;
  const ridge = {
    top,
    a,
    from,
    halfWidth: Math.sqrt(
      Math.max(
        0,
        (reach + MEANDER_SPUR.coreFadeCells[1]) * (reach + MEANDER_SPUR.coreFadeCells[1]) -
          from * from,
      ),
    ),
  };
  const [r0, r1] = C.plainRadiusCells;
  // Svah údolí jako esovka (smoothstep) – nejprudší uprostřed `wallFallM`.
  const wallSpan = (1.5 * depthM) / C.wallFallM;
  // Jádro klínu přejde do zdvihu údolí do stran stejně pozvolna jako svah údolí (`wallSpan`), ne
  // na `coreFadeCells` Skalního meandru – zdvih tu bývá 60–80 m, za 10 políček by to byl prstenec
  // srázu ≈ 10 m na políčko (kolo 4 soutoku 1. 12. 2026).
  const [fade0, fade1] = MEANDER_SPUR.coreFadeCells;
  const coreFade = [fade0, fade0 + Math.max(fade1 - fade0, wallSpan)] as const;
  const floorAt = (x: number, y: number): number =>
    narrowCells + (plainCells - narrowCells) * (1 - smoothstep(r0, r1, length2(x - j.x, y - j.y)));
  // Rovina u soutoku: dno údolí klesne k hladině nejbližšího toku + `plainAboveM` (niva s loukami),
  // k okraji dna a od soutoku plynule – jen snižuje.
  for (let i = 0; i < heights.length; i++) {
    if (flow[i]) continue;
    const x = i % size;
    const y = Math.floor(i / size);
    const near = 1 - smoothstep(r0, r1, length2(x - j.x, y - j.y));
    const floor = floorAt(x, y);
    const edge =
      1 - smoothstep(floor - C.plainFootCells[0], floor + C.plainFootCells[1], toFlow[i]!);
    if (near * edge <= 0) continue;
    // Hladina pod rovinou – řeka a přítok vážené podle vzdálenosti (1 / d²), ne hladina nejbližšího
    // bodu: kde se nejbližší tok mění, hladiny se liší i o metry a rovina by tam měla schod (kolo 4
    // soutoku 1. 12. 2026).
    const [riverD, riverLevel] = nearestLevel(river, x, y);
    const [streamD, streamLevel] = nearestLevel(stream, x, y);
    const wr = 1 / (1 + riverD * riverD);
    const ws = 1 / (1 + streamD * streamD);
    const target = (riverLevel * wr + streamLevel * ws) / (wr + ws) + C.plainAboveM;
    if (heights[i]! > target) heights[i] = heights[i]! - (heights[i]! - target) * near * edge;
  }
  // Zdvih údolí: dno (rovina u soutoku, proti proudu užší), dál svah `wallFallM` po vrchovinu.
  const steep = new Float32Array(size * size);
  const lift = new Float32Array(size * size);
  for (let i = 0; i < lift.length; i++) {
    if (flow[i]) continue;
    const x = i % size;
    const y = Math.floor(i / size);
    const floor = floorAt(x, y);
    steep[i] = depthM * smoothstep(0, wallSpan, toFlow[i]! - floor);
    let l = steep[i]!;
    if (spurSide[i]) {
      // Za šíjí nejvýš po hřeben (`throatCap`), jádro klínu s ostrožnou zůstane dole (tvar dá
      // masiv), k šíji plynule.
      const dx = x - spot.center.x;
      const dy = y - spot.center.y;
      const u = dx * spot.dir.x + dy * spot.dir.y;
      const v = -dx * spot.dir.y + dy * spot.dir.x;
      l = Math.min(l, Math.max(0, throatCap(u, v, ridge) - heights[i]!));
      l *= 1 - coreKeep(u, length2(dx, dy), from, reach, coreFade);
    }
    lift[i] = l;
  }
  // Rovina vsi zůstane dole (dno údolí): do `villageFloorCells` od vsi bez zdvihu, dál svah
  // `wallFallM` – ves leží v zátoce roviny, která se k údolí otevře.
  const tilt = terrain.tilt ?? new Float32Array(size * size);
  for (let i = 0; i < lift.length; i++) {
    if (flow[i]) continue;
    const x = i % size;
    const y = Math.floor(i / size);
    const village = length2(x - villageSite.x, y - villageSite.y);
    const l = Math.min(lift[i]!, depthM * smoothstep(0, wallSpan, village - C.villageFloorCells));
    lift[i] = l;
    if (l === 0) continue;
    heights[i] = heights[i]! + l;
    // Úrodnost vidí krajinu bez stoupnutí i bez svahů údolí – krajina stoupá jako celek (jako svah
    // od roviny potoka k vrchovině u Skalního meandru); svahy masivu ostrožny počítá (`sculptMassif`).
    tilt[i] = tilt[i]! + l;
  }
  terrain.tilt = tilt;

  const before = heights.slice();
  sculptMassif(
    terrain,
    {
      ...spot,
      size: spurSize,
      top,
      phases,
      from,
      reach,
      frontCos: C.frontCos,
      coreFadeCells: coreFade,
    },
    spurSide,
    lift,
  );
  ridgeOut(terrain, spot, ridge, spurSide);
  // Pole i nahoře (plošina Závisti): úrodnost vidí plošinu na výšce před masivem – rovina, ne kopec.
  const outline = 1 + MEANDER_SPUR.massif.outlineShare;
  for (let i = 0; i < heights.length; i++) {
    if (water[i] || !spurSide[i] || Math.abs(heights[i]! - top) > SPUR.plateauDropM) continue;
    const dx = (i % size) - spot.center.x;
    const dy = Math.floor(i / size) - spot.center.y;
    const u = (dx * spot.dir.x + dy * spot.dir.y) / a;
    const v = (-dx * spot.dir.y + dy * spot.dir.x) / spurSize.halfWidth;
    if (length2(u, v) > outline) continue;
    tilt[i] = tilt[i]! + Math.max(0, heights[i]! - before[i]!);
  }
  addSkeletonSpur(terrain, {
    kind: 'confluence',
    center: spot.center,
    dir: spot.dir,
    top,
    reference,
    faceFallM: CONFLUENCE.faceFallM,
    sculpted: true,
    ...spurSize,
  });
  // Plocha podle losu do popisu ostrožny (poslední – právě přidaná) pro kontrolu typu.
  const promontories = terrain.promontories!;
  promontories[promontories.length - 1] = { ...promontories.at(-1)!, targetHa };
  return terrain;
}

/** Vzdálenost (políčka) k nejbližšímu bodu toku a jeho hladina. */
function nearestLevel(course: readonly StreamPoint[], x: number, y: number): [number, number] {
  let best = course[0]!;
  let bestD = Infinity;
  for (const p of course) {
    const d = length2(p.x - x, p.y - y);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return [bestD, best.level];
}

/** Poloosy plošiny (políčka) pro plochu `ha` – elipsa v poměru stran `SPUR`. */
export function plateauSize(ha: number): Required<SpurSize> {
  const cells = (ha * 10_000) / (CELL_SIZE_M * CELL_SIZE_M);
  const ratio = SPUR.halfLength / SPUR.halfWidth;
  const halfWidth = Math.sqrt(cells / (Math.PI * ratio));
  return { halfLength: halfWidth * ratio, halfWidth };
}

/** Kroky cesty vozem – na políčko vzdálené dvě políčka (16 směrů). */
const CART_STEPS: readonly Cell[] = [
  { x: 2, y: 0 },
  { x: 2, y: 1 },
  { x: 2, y: 2 },
  { x: 1, y: 2 },
  { x: 0, y: 2 },
  { x: -1, y: 2 },
  { x: -2, y: 2 },
  { x: -2, y: 1 },
  { x: -2, y: 0 },
  { x: -2, y: -1 },
  { x: -2, y: -2 },
  { x: -1, y: -2 },
  { x: 0, y: -2 },
  { x: 1, y: -2 },
  { x: 2, y: -2 },
  { x: 2, y: -1 },
];

/** Leží bod uvnitř mnohoúhelníku (políčka)? */
function insideOutline(outline: readonly Cell[], x: number, y: number): boolean {
  let inside = false;
  for (let k = 0, m = outline.length - 1; k < outline.length; m = k++) {
    const p = outline[k]!;
    const q = outline[m]!;
    if (p.y > y !== q.y > y && x < ((q.x - p.x) * (y - p.y)) / (q.y - p.y) + p.x) {
      inside = !inside;
    }
  }
  return inside;
}

/** Bod mřížky pěšin pro vůz: suchý, brod, nebo hluboká voda (`cartRouteToPlateau`). */
const DRY = 1;
const FORD = 2;
const DEEP = 3;

/**
 * Cesta vozem od místa pro vesnici na plošinu ostrožny (kontrola typu soutoku –
 * `SKELETON_CONFLUENCE.cartMaxGrade`): nejkratší cesta po krocích dvou políček, každý krok jako
 * osa v `axisCartCheck` – kusy dvou buněk mřížky pěšin se sklonem nejvýš `cartMaxGrade`, voda jen
 * brodem (mělčina řeky nebo přítoku) – do obrysu plošiny. Vrací délku (m) a políčka cesty od vsi,
 * nebo null, když vůz nahoru nevyjede.
 */
export function cartRouteToPlateau(
  l: Landscape,
  promontory: Pick<Promontory, 'outline'>,
): { lengthM: number; cells: number[] } | null {
  const { size, heights, surface, villageSite, cellSizeM } = l;
  const C = SKELETON_CONFLUENCE;
  const per = C.cartGridPerCell;
  const last = (size - 1) * per;
  const isWater = (x: number, y: number): boolean =>
    surface[Math.max(0, Math.min(size - 1, y)) * size + Math.max(0, Math.min(size - 1, x))] ===
    SURFACE_CODES.water;
  // Výška bodu mřížky – bilineárně mezi středy políček (jako mřížka pěšin).
  const height = (gx: number, gy: number): number => {
    const cx = Math.min(last, Math.max(0, gx));
    const cy = Math.min(last, Math.max(0, gy));
    const tx = Math.min(size - 2, Math.floor(cx / per));
    const ty = Math.min(size - 2, Math.floor(cy / per));
    const fx = (cx - tx * per) / per;
    const fy = (cy - ty * per) / per;
    const at = (x: number, y: number): number => heights[y * size + x]!;
    const top = at(tx, ty) + (at(tx + 1, ty) - at(tx, ty)) * fx;
    const bottom = at(tx, ty + 1) + (at(tx + 1, ty + 1) - at(tx, ty + 1)) * fx;
    return top + (bottom - top) * fy;
  };
  // Voda bodu mřížky (jako pěšiny): u vodního políčka podle osy toků – v korytě brod, kde je
  // mělčina, jinak hluboká voda; vodní políčko mimo koryto (tůňka) taky neprůchodné.
  const waters = watersCenterline(l);
  const half = (size * cellSizeM) / 2;
  const width = last + 1;
  const wet = new Uint8Array(width * width);
  const wetAt = (gx: number, gy: number): number => {
    if (gx < 0 || gy < 0 || gx > last || gy > last) return DEEP;
    const g = gy * width + gx;
    if (wet[g]) return wet[g]!;
    const tx = Math.round(gx / per);
    const ty = Math.round(gy / per);
    let near = false;
    for (let dy = -1; dy <= 1 && !near; dy++) {
      for (let dx = -1; dx <= 1 && !near; dx++) near = isWater(tx + dx, ty + dy);
    }
    let kind = DRY;
    if (near) {
      const sample = waters.nearest(
        -half + cellSizeM / 2 + (gx * cellSizeM) / per,
        -half + cellSizeM / 2 + (gy * cellSizeM) / per,
        BANK_REACH_M,
      );
      if (sample.bankDistance < 0) kind = sample.shallow >= C.cartFordShallow ? FORD : DEEP;
      else if (isWater(tx, ty)) kind = DEEP;
    }
    wet[g] = kind;
    return kind;
  };
  const pieceM = (2 * cellSizeM) / per;
  const steps = CART_STEPS.map((d) => {
    const lengthM = length2(d.x, d.y) * cellSizeM;
    return { ...d, lengthM, pieces: Math.max(1, Math.ceil(lengthM / pieceM)) };
  });
  // Projede vůz krokem z políčka (x, y) o `step`? Body kroku zaokrouhlené na mřížku pěšin.
  const passes = (x: number, y: number, step: (typeof steps)[number]): boolean => {
    const rise = (C.cartMaxGrade * step.lengthM) / step.pieces;
    let previous = height(x * per, y * per);
    for (let q = 1; q <= step.pieces; q++) {
      const gx = Math.round((x + (step.x * q) / step.pieces) * per);
      const gy = Math.round((y + (step.y * q) / step.pieces) * per);
      if (wetAt(gx, gy) === DEEP) return false;
      const h = height(gx, gy);
      if (Math.abs(h - previous) > rise) return false;
      previous = h;
    }
    return true;
  };
  const target = new Uint8Array(size * size);
  let minX = size;
  let minY = size;
  let maxX = 0;
  let maxY = 0;
  for (const p of promontory.outline) {
    minX = Math.min(minX, Math.floor(p.x));
    minY = Math.min(minY, Math.floor(p.y));
    maxX = Math.max(maxX, Math.ceil(p.x));
    maxY = Math.max(maxY, Math.ceil(p.y));
  }
  for (let y = Math.max(0, minY); y <= Math.min(size - 1, maxY); y++) {
    for (let x = Math.max(0, minX); x <= Math.min(size - 1, maxX); x++) {
      if (insideOutline(promontory.outline, x, y)) target[y * size + x] = 1;
    }
  }
  const start = villageSite.y * size + villageSite.x;
  const distance = new Float64Array(size * size).fill(Infinity);
  const previous = new Int32Array(size * size).fill(-1);
  const done = new Uint8Array(size * size);
  const heap = new MinHeap();
  distance[start] = 0;
  heap.push(start, 0);
  while (heap.size > 0) {
    const i = heap.pop();
    if (done[i]) continue;
    done[i] = 1;
    if (target[i]) {
      const cells: number[] = [];
      for (let c = i; c >= 0; c = previous[c]!) cells.push(c);
      return { lengthM: distance[i]!, cells: cells.reverse() };
    }
    const x = i % size;
    const y = Math.floor(i / size);
    for (const step of steps) {
      const nx = x + step.x;
      const ny = y + step.y;
      if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
      const j = ny * size + nx;
      const d = distance[i]! + step.lengthM;
      if (done[j] || d >= distance[j]! || !passes(x, y, step)) continue;
      distance[j] = d;
      previous[j] = i;
      heap.push(j, d);
    }
  }
  return null;
}
