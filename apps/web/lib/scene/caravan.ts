// Karavana výpravy k sousedovi ve scéně (docs/design/trade.md – Ve scéně; Martin 19. 10. 2026:
// „Měl bych vidět skupinu lidí, jak jde po té zemské stezce s nákladem pro sousední vesnici.
// Zpátky by se mělo vracet o dva lidi víc, když jsem si je objednal. Až bude vůz, pojedou zásoby
// na voze a ušetří se člověkodny.“). Čisté funkce bez Babylonu: kde na zemské stezce karavana je
// (jedna skupina, ne proud nosičů), kdo v ní jde tam a kdo zpátky a kde stojí každý člen.
//
// Časový rozvrh (travel.md – Pravidla 4; Martin 5. 12. 2026: „2, stejné tempo a vidět je ve
// scéně“): karavana jde po domovské mapě v oknech z výpočtu cesty (`SceneExpedition.out`, `back`
// v tisícinách herního dne – ven od začátku dne odchodu, za krajem mapy v čase `homeMilli`,
// zpátky `homeMilli` před dnem návratu) ve skutečném čase podle hodin vsi – tempem pochodu výprav,
// jako karavany kupců (`expeditionTimeline`). Mezi okny je za krajem mapy. Jádro výpravu ukončí
// na začátku dne návratu – scéna si běžící karavanu pamatuje do jejího návratu a chvíle v hloučku
// (activity-memory.ts), naráz jich tak může jít víc.
// Dobytek (trade.md – Dobytek ve třech druzích; Martin 20. 10. 2026: „s dobytkem by také mělo jít
// obchodovat“) jde po svých za vozy po dvou vedle sebe – prodaný tam, koupený zpátky – a za ním
// honák (nosič výpravy); kreslí ho stádo vsi (livestock.ts) podle týchž míst jako lidi.
import type { ExpeditionWindow, SceneExpedition } from '../village-view';

/**
 * Body cesty karavany: zemská stezka výpravy, nebo čára krajinou ke kraji mapy (nákup u souseda
 * bez stezky – crafts.md, Nákup u sousedů); bez nich prázdné.
 */
export function caravanPoints(
  e: Pick<SceneExpedition, 'trailId' | 'line'>,
  trails: readonly { id: number; points: readonly { x: number; z: number }[] }[] | undefined,
): readonly { x: number; z: number }[] {
  if (e.line) return e.line;
  return (trails ?? []).find((t) => t.id === e.trailId)?.points ?? [];
}

/** Rozestup lidí v karavaně (m, postavy jsou zvětšené), vozů a řad dobytka za sebou (m). */
export const CARAVAN_GAP_M = { person: 1.9, cart: 9, animal: 3.2 } as const;
/** Dobytek jde po dvou vedle sebe – vlevo a vpravo od osy (m). */
export const CARAVAN_ANIMAL_SIDE_M = 0.95;
/** Pomocník u vozu jde vedle něj (m vlevo od osy). */
export const CART_HELPER_SIDE_M = 1.7;

/** Okno herního dne (skutečný čas, ms). */
export interface DayWindow {
  startMs: number;
  endMs: number;
}

/** Kdo v karavaně jde a jak. */
export type CaravanRole = 'porter' | 'helper' | 'leaving' | 'coming';

/** Člen karavany: kdo, jak daleko za čelem (m), vedle osy (m) a pohlaví a věk (postava). */
export interface CaravanMember {
  key: string;
  role: CaravanRole;
  /** Vzdálenost za čelem karavany (m) – u vozu a pomocníka kolikátý vůz. */
  behind: number;
  side: number;
  /** Pohlaví a věk – lidé, kteří se stěhují (z jádra); u nosičů a pomocníků null (jak padne). */
  sex: 'male' | 'female' | null;
  age: number | null;
  /** Nese náklad (nosič na cestě se zbožím). */
  loaded: boolean;
}

/** Kus dobytka v karavaně: kráva nebo vůl, jak daleko za čelem (m) a vedle osy (m). */
export interface CaravanAnimal {
  key: string;
  kind: 'cow' | 'ox';
  behind: number;
  side: number;
}

/** Karavana jedním směrem: lidé, vozy (vzdálenost za čelem), dobytek a délka zástupu. */
export interface CaravanColumn {
  members: CaravanMember[];
  carts: number[];
  animals: CaravanAnimal[];
  length: number;
}

/** Kdo jde tam (nosiči a pomocníci u vozů, lidé, kteří odcházejí) a kdo zpátky (s přišlými). */
export interface CaravanPlan {
  out: CaravanColumn;
  back: CaravanColumn;
}

/** Kolik lidí s vozy jde vedle vozu (honák je u spřežení – kreslí ho vůz). */
function helpersPerCart(): number {
  return 1;
}

/**
 * Zástup jedním směrem: vozy v čele (po CARAVAN_GAP_M.cart), u každého pomocník vedle, za nimi
 * dobytek po dvou (krávy, pak voli), za ním nosiči s nákladem (`loaded`) – s dobytkem i honák –,
 * na konci lidé, kteří se stěhují (bez nákladu).
 */
function column(
  e: SceneExpedition,
  direction: 'out' | 'back',
  people: SceneExpedition['leaving'],
  loaded: boolean,
): CaravanColumn {
  const carts = e.carts.map((_, i) => i * CARAVAN_GAP_M.cart);
  const members: CaravanMember[] = [];
  e.carts.forEach((_, i) => {
    for (let h = 0; h < helpersPerCart(); h++) {
      members.push({
        key: `${direction}:helper:${i}:${h}`,
        role: 'helper',
        behind: i * CARAVAN_GAP_M.cart,
        side: CART_HELPER_SIDE_M,
        sex: null,
        age: null,
        loaded: false,
      });
    }
  });
  // lidé výpravy bez vozů nesou náklad; s vozy jde s každým vozem honák (u spřežení) a pomocník
  const walkers = Math.max(0, e.porters - e.carts.length * e.cartCrew);
  let behind = e.carts.length > 0 ? e.carts.length * CARAVAN_GAP_M.cart : 0;
  // dobytek po dvou za vozy, honák (první nosič) za ním
  const herd = e.cattle?.[direction] ?? { cows: 0, oxen: 0 };
  const kinds = [...Array<'cow'>(herd.cows).fill('cow'), ...Array<'ox'>(herd.oxen).fill('ox')];
  const animals: CaravanAnimal[] = kinds.map((kind, i) => ({
    key: `${direction}:animal:${i}`,
    kind,
    behind: behind + Math.floor(i / 2) * CARAVAN_GAP_M.animal,
    side: kinds.length === 1 ? 0 : i % 2 === 0 ? CARAVAN_ANIMAL_SIDE_M : -CARAVAN_ANIMAL_SIDE_M,
  }));
  if (animals.length > 0) behind += Math.ceil(animals.length / 2) * CARAVAN_GAP_M.animal;
  for (let i = 0; i < walkers; i++) {
    members.push({
      key: `${direction}:porter:${i}`,
      role: 'porter',
      behind,
      side: 0,
      sex: null,
      age: null,
      loaded,
    });
    behind += CARAVAN_GAP_M.person;
  }
  people.forEach((p, i) => {
    members.push({
      key: `${direction}:${direction === 'out' ? 'leaving' : 'coming'}:${i}`,
      role: direction === 'out' ? 'leaving' : 'coming',
      behind,
      side: 0,
      sex: p.sex,
      age: p.age,
      loaded: false,
    });
    behind += CARAVAN_GAP_M.person;
  });
  return { members, carts, animals, length: Math.max(0, behind - CARAVAN_GAP_M.person) };
}

/**
 * Kdo v karavaně jde: tam nosiči se zbožím (s vozy jen pomocníci u vozů – náklad veze vůz),
 * prodaný dobytek a lidé, které ves dává sousedovi; zpátky tíž nosiči (s nákladem, jen když
 * výprava něco veze), koupený dobytek a lidé od souseda, kteří s výpravou přijdou.
 */
export function caravanPlan(e: SceneExpedition): CaravanPlan {
  return {
    out: column(e, 'out', e.leaving, e.carriesOut),
    back: column(e, 'back', e.coming, e.carriesBack),
  };
}

/** Po návratu stojí karavana chvíli v hloučku u začátku stezky, pak jdou lidé domů (s). */
export const CARAVAN_LINGER_S = 20;

/** Rozvrh karavany ve skutečném čase (ms) a rychlost čela tam a zpátky (m/s). */
export interface CaravanTimeline {
  startMs: number;
  /** Poslední člen zástupu je za krajem mapy (u souseda na konci cesty). */
  outEndMs: number;
  /** Čelo se objeví na kraji mapy na cestě zpátky. */
  awayEndMs: number;
  /** Poslední člen došel na začátek stezky. */
  endMs: number;
  speed: { out: number; back: number };
}

/** Herní den, kdy právě běžící cesta karavany začala – scéna bere okno toho dne z hodin vsi. */
export function expeditionStartDay(e: { out: ExpeditionWindow }): number {
  return Math.floor(e.out.fromMilli / 1000);
}

/** Klíč karavany – výprava a začátek běžící cesty (víc jízd = víc karavan). */
export function caravanKey(e: Pick<SceneExpedition, 'id' | 'out'>): string {
  return `${e.id}:${e.out.fromMilli}`;
}

/** Výprava, jejíž karavaně patří postava s klíčem `key` (`caravan:<caravanKey>:…`); jinak null. */
export function expeditionOfFigure(
  expeditions: readonly SceneExpedition[],
  key: string,
): SceneExpedition | null {
  return expeditions.find((e) => key.startsWith(`caravan:${caravanKey(e)}:`)) ?? null;
}

/**
 * Klíč postavy karavany (`caravan:<caravanKey>:…`) pro klik a kroužky: postava dne (cizí lidé
 * karavany) ho nese sama, člověka vsi (nosič, pomocník u vozu) kreslí rozvrh jako `person:<id>` –
 * klíč je jeho úloha karavany dne (`tasks` – obsazení dne). Jinak null.
 */
export function caravanFigureKey(
  figure: { key: string; person?: number },
  tasks: ReadonlyMap<number, { key: string; job: { kind: string } }>,
): string | null {
  if (figure.key.startsWith('caravan:')) return figure.key;
  const task = figure.person !== undefined ? tasks.get(figure.person) : undefined;
  return task?.job.kind === 'caravan' ? task.key : null;
}

/**
 * Převod herního času (tisíciny dne) na skutečný (ms) z okna dne `day` – herní den má stálou
 * délku (herní čas je čistá funkce skutečného – calendar.ts), dny před ním a po něm navazují.
 */
export function milliDayClock(window: DayWindow, day: number): (milliDay: number) => number {
  const dayMs = window.endMs - window.startMs;
  return (milliDay) => window.startMs + ((milliDay - day * 1000) * dayMs) / 1000;
}

/**
 * Rozvrh karavany v oknech cesty na domovské mapě (travel.md – Pravidla 4): čelo vyjde ze začátku
 * stezky na začátku okna ven a poslední člen je za krajem mapy na jeho konci; zpátky se čelo
 * objeví na kraji mapy na začátku okna domů a poslední člen dojde na začátek stezky na jeho konci.
 * Rychlost každé cesty = (stezka `trailM` + zástup) ÷ délka okna; `msOf` – herní čas na skutečný
 * s hodinami vsi (`milliDayClock`).
 */
export function expeditionTimeline(
  e: Pick<SceneExpedition, 'out' | 'back'>,
  msOf: (milliDay: number) => number,
  trailM: number,
  columns: { out: number; back: number },
): CaravanTimeline {
  const startMs = msOf(e.out.fromMilli);
  // prázdné okno (nemělo by nastat) – cesta trvá aspoň milisekundu, karavana se nevrací dřív
  const outEndMs = Math.max(startMs + 1, msOf(e.out.toMilli));
  const awayEndMs = Math.max(outEndMs, msOf(e.back.fromMilli));
  const endMs = Math.max(awayEndMs + 1, msOf(e.back.toMilli));
  return {
    startMs,
    outEndMs,
    awayEndMs,
    endMs,
    speed: {
      out: ((trailM + columns.out) / (outEndMs - startMs)) * 1000,
      back: ((trailM + columns.back) / (endMs - awayEndMs)) * 1000,
    },
  };
}

/**
 * Rozvrh karavany z okna dne, kdy běžící cesta začala (`window` – okno `expeditionStartDay`),
 * délky stezky a zástupů – `expeditionTimeline` s hodinami z toho okna.
 */
export function expeditionTimelineIn(
  e: Pick<SceneExpedition, 'out' | 'back'>,
  window: DayWindow,
  trailM: number,
  columns: { out: number; back: number },
): CaravanTimeline {
  return expeditionTimeline(e, milliDayClock(window, expeditionStartDay(e)), trailM, columns);
}

/** Úsek cesty karavany: tam po stezce, u souseda za krajem mapy, zpátky po stezce, doma. */
export type CaravanLeg = 'out' | 'away' | 'back' | 'done';

/** Kde je čelo karavany: úsek a vzdálenost čela od začátku stezky (m – může být mimo 0…L). */
export interface CaravanHead {
  leg: CaravanLeg;
  head: number;
  /** Rychlost čela po stezce (m/s; 0 – stojí). */
  speed: number;
}

/**
 * Čelo karavany v okamžiku `nowMs` na stezce délky `trailM` (m) – tam: čelo jde od začátku
 * stezky, až za kraj mapy dojde i poslední člen; zpátky: čelo se objeví na kraji mapy a jde
 * k začátku stezky, až tam dojde i poslední. Před odchodem stojí na začátku, po návratu chvíli
 * v hloučku (CARAVAN_LINGER_S), pak je doma (`done` – není vidět).
 */
export function caravanHead(
  t: CaravanTimeline,
  nowMs: number,
  trailM: number,
  columns: { out: number; back: number },
): CaravanHead {
  if (nowMs < t.startMs) return { leg: 'out', head: 0, speed: 0 };
  if (nowMs < t.outEndMs) {
    return { leg: 'out', head: ((nowMs - t.startMs) / 1000) * t.speed.out, speed: t.speed.out };
  }
  if (nowMs < t.awayEndMs) return { leg: 'away', head: trailM, speed: 0 };
  if (nowMs < t.endMs) {
    const head = trailM - ((nowMs - t.awayEndMs) / 1000) * t.speed.back;
    return { leg: 'back', head, speed: t.speed.back };
  }
  if (nowMs < t.endMs + CARAVAN_LINGER_S * 1000) {
    return { leg: 'back', head: -columns.back, speed: 0 };
  }
  return { leg: 'done', head: 0, speed: 0 };
}

/** Kde je člen karavany na stezce: vzdálenost od začátku (m), jestli je vidět, jestli stojí. */
export interface MemberSpot {
  /** Vzdálenost od začátku stezky (m, 0…L). */
  s: number;
  visible: boolean;
  /**
   * Stojí v hloučku u začátku stezky (ještě nevyrazil / už došel) – pořadí v hloučku; jinak null.
   */
  waiting: number | null;
}

/**
 * Kde je člen `index` (v pořadí zástupu) ve vzdálenosti `behind` za čelem: tam za čelem (blíž
 * vsi), zpátky za čelem (dál od vsi). Za krajem mapy (s > L) není vidět; před odchodem a po
 * příchodu stojí v hloučku u začátku stezky.
 */
export function memberSpot(
  head: CaravanHead,
  behind: number,
  trailM: number,
  index: number,
): MemberSpot {
  if (head.leg === 'away' || head.leg === 'done')
    return { s: trailM, visible: false, waiting: null };
  const s = head.leg === 'out' ? head.head - behind : head.head + behind;
  if (s > trailM) return { s: trailM, visible: false, waiting: null };
  if (s < 0) return { s: 0, visible: true, waiting: index };
  return { s, visible: true, waiting: null };
}

/** Hlouček u začátku stezky: řady po třech za začátkem, proti směru stezky (m – vpřed, vlevo). */
export function waitingOffset(index: number): { back: number; side: number } {
  const row = Math.floor(index / 3);
  return { back: 1.6 + row * 1.5, side: ((index % 3) - 1) * 1.2 };
}
