import { describe, expect, it } from 'vitest';
import { CARAVANS, OXEN, type TravellerOnCell } from '@bohemia/game';
import { CARAVAN_GAP_M } from '../caravan';
import {
  MERCHANT_CARTS,
  MERCHANT_HELPERS,
  merchantColumnLength,
  pickTraveller,
  sceneTravellers,
  travellerCartPlans,
  travellerFigures,
  travellerHead,
  type OwnTravels,
  type SceneTraveller,
} from '../travellers';

// Cesty mapou vsi ve scéně (docs/code/scene-village.md – Karavany kupců ve scéně, Cesty mezi vsemi
// ve scéně): čelo na podílu času po ose stezky, karavana kupců s vozy, cizí výpravy, zásilky a lidé
// od kraje k brance a zpět, nic za krajem mapy, čekání u brodu.

const CELL = { x: 10, y: 10 };
const GATE = { x: 120, z: 0 };
const NONE: OwnTravels = { villageId: 'v1', expeditions: new Set() };
const base: TravellerOnCell = {
  key: 'caravan:600:0',
  kind: 'caravan',
  prev: { x: 9, y: 10 },
  next: { x: 11, y: 10 },
  enterMs: 1_000_000,
  exitMs: 1_100_000,
  waiting: false,
};

function scene(c: Partial<TravellerOnCell> = {}): SceneTraveller {
  return sceneTravellers([{ ...base, ...c }], null, CELL, GATE, NONE)[0]!;
}

/** Cizí výprava na trh k nám – od západní strany k brance. */
const visit: TravellerOnCell = {
  key: 'market:v2:7:there',
  kind: 'market',
  prev: { x: 9, y: 10 },
  next: null,
  enterMs: 1_000_000,
  exitMs: 1_100_000,
  waiting: false,
  party: { people: 3, carts: 1, cattle: 2, horses: 1 },
  homeVillageId: 'v2',
  expeditionId: 7,
};

describe('karavany kupců ve scéně – vzhled jako dřív', () => {
  it('bez krajiny úsečka od strany předchozí mapy ke straně další', () => {
    const path = scene().path;
    expect(path[0]).toEqual({ x: -960, z: 0 });
    expect(path[path.length - 1]).toEqual({ x: 960, z: 0 });
  });

  it('čelo na podílu času po délce osy, rychlost délka / čas', () => {
    const head = travellerHead(base, 1920, 1_050_000);
    expect(head.s).toBeCloseTo(960);
    expect(head.speed).toBeCloseTo(19.2);
  });

  it('vozy: jeden na spřežení zvířat karavany, vozka na voze a pomocník vedle', () => {
    expect(MERCHANT_CARTS).toBe(CARAVANS.animals / OXEN.teamSize);
    expect(MERCHANT_CARTS + MERCHANT_HELPERS).toBe(CARAVANS.people);
    const plans = travellerCartPlans([scene()]);
    expect(plans).toHaveLength(MERCHANT_CARTS);
    const at = plans.map((p) => p.at(1_050_000));
    expect(at.every((a) => a.visible && a.leg === 'out')).toBe(true);
    // vozy za sebou po rozestupu karavany výpravy
    expect(at[0]!.s - at[1]!.s).toBeCloseTo(CARAVAN_GAP_M.cart, 0);
    expect(at[0]!.s).toBeCloseTo(plans[0]!.routes.out.length / 2, -1);
  });

  it('pomocníci jdou vlevo vedle korby svého vozu (sever při jízdě na východ)', () => {
    const out = travellerFigures([scene()], 1_050_000);
    expect(out.figures).toHaveLength(MERCHANT_HELPERS);
    expect(out.animals).toHaveLength(0);
    expect(out.moving).toBe(true);
    expect(out.figures[0]!.z).toBeGreaterThan(0);
    expect(out.figures[0]!.x).toBeLessThan(0);
    expect(out.figures[0]!.hx).toBeCloseTo(1);
  });

  it('před vjezdem a po výjezdu celé karavany nic; těsně po vjezdu jen první vůz', () => {
    const visible = (now: number): number =>
      travellerCartPlans([scene()]).filter((p) => p.at(now).visible).length;
    expect(visible(999_000)).toBe(0);
    expect(visible(1_100_000 + 60_000)).toBe(0);
    expect(visible(1_000_100)).toBe(1);
    expect(travellerFigures([scene()], 1_000_100).figures).toHaveLength(0);
  });

  it('u zatopeného brodu stojí celá karavana na kraji mapy', () => {
    const waiting = scene({ waiting: true });
    const out = travellerFigures([waiting], 900_000);
    expect(out.figures).toHaveLength(MERCHANT_HELPERS);
    expect(out.moving).toBe(false);
    expect(out.figures.every((f) => f.clip === 'idle')).toBe(true);
    const plans = travellerCartPlans([waiting]);
    expect(plans.every((p) => p.at(900_000).visible && p.at(900_000).speed === 0)).toBe(true);
    expect(merchantColumnLength()).toBeGreaterThan((MERCHANT_CARTS - 1) * CARAVAN_GAP_M.cart);
  });

  it('den ve vsi: čelo dojede k zastávce, stojí `stayMs` a zbytek osy dojede v čase, co zbývá', () => {
    // bez krajiny a bez branky (ves bez dvorce) zastávka v půli osy; 100 s na mapě, z toho 40 s
    // ve vsi – jede 60 s
    const stay = sceneTravellers([{ ...base, stayMs: 40_000 }], null, CELL, null, NONE)[0]!;
    expect(stay.stopS).toBeCloseTo(960);
    const at = (now: number): { s: number; speed: number } =>
      travellerHead(stay, 1920, now, stay.stopS);
    expect(at(1_015_000).s).toBeCloseTo(480);
    expect(at(1_015_000).speed).toBeCloseTo(32);
    expect(at(1_030_000)).toEqual({ s: 960, speed: 0 });
    expect(at(1_069_999)).toEqual({ s: 960, speed: 0 });
    expect(at(1_085_000).s).toBeCloseTo(1440);
    const out = travellerFigures([stay], 1_050_000);
    expect(out.moving).toBe(false);
    expect(out.figures.every((f) => f.clip === 'idle')).toBe(true);
    expect(travellerCartPlans([stay]).every((p) => p.at(1_050_000).speed === 0)).toBe(true);
  });
});

describe('karavana v boji přepadení (plán 2026-12-06-groups – Úloha B14)', () => {
  it('stojí, kde byla v okamžiku pohledu (`heldMs`); vozy stojí, pomocníci jsou v boji', () => {
    const held = scene({ heldMs: 1_050_000 });
    expect(held.heldMs).toBe(1_050_000);
    const head = travellerHead(held, 1920, 1_090_000);
    expect(head.s).toBeCloseTo(960);
    expect(head.speed).toBe(0);
    const at = travellerCartPlans([held]).map((p) => p.at(1_200_000));
    expect(at.every((a) => a.visible && a.speed === 0)).toBe(true);
    expect(at[0]!.s).toBeCloseTo(960, -1);
    expect(travellerFigures([held], 1_090_000).figures).toEqual([]);
    expect(scene().heldMs).toBeUndefined();
  });
});

describe('uprchlí kupci (news.md – Přepadení karavany, bod 1; plán zpráv – Úloha 4)', () => {
  const party = { people: 2, carts: 0, cattle: 0, horses: 0 };
  it('jdou pěšky jako noha s posádkou – bez vozů; v boji je kreslí boj', () => {
    const [walk] = sceneTravellers([{ ...base, key: 'refugee:k', party }], null, CELL, null, NONE);
    expect(walk!.column).toMatchObject({ carts: 0, helpers: 0, walkers: 2 });
    const held = sceneTravellers(
      [{ ...base, key: 'refugee:k', party, heldMs: 1_050_000 }],
      null,
      CELL,
      null,
      NONE,
    );
    expect(held).toEqual([]);
  });
});

describe('kupci ve vsi zajedou k brance dvorce (markets.md – Dálkové karavany, Den ve vsi)', () => {
  const gate = { x: 120, z: 300 };
  const visit = (): SceneTraveller =>
    sceneTravellers([{ ...base, stayMs: 40_000 }], null, CELL, gate, NONE)[0]!;

  it('ze strany k brance, den stojí čelem u branky a vozy za ním, pak zpět a dál k další mapě', () => {
    const t = visit();
    const toGate = Math.hypot(960 + 120, 300);
    expect(t.stopS).toBeCloseTo(toGate);
    expect(t.path[0]).toEqual({ x: -960, z: 0 });
    expect(t.path.at(-1)).toEqual({ x: 960, z: 0 });
    expect(t.path).toContainEqual(gate);
    const total = toGate + Math.hypot(960 - 120, 300);
    // 100 s na mapě, 40 s u branky: dojede za 60 s × podíl cesty k brance
    expect(travellerHead(t, total, 1_050_000, t.stopS)).toEqual({ s: t.stopS, speed: 0 });
    const out = travellerFigures([t], 1_050_000);
    expect(out.moving).toBe(false);
    // vozy stojí za čelem na cestě k brance (západně od ní)
    expect(out.figures.every((f) => f.x < gate.x)).toBe(true);
    expect(travellerHead(t, total, 1_099_000, t.stopS).s).toBeGreaterThan(t.stopS);
  });

  it('bez zastávky projede po stezce jako dřív, k brance nezajede', () => {
    const t = sceneTravellers([base], null, CELL, gate, NONE)[0]!;
    expect(t.path).not.toContainEqual(gate);
    expect(t.stopS).toBeCloseTo(960);
  });
});

describe('klik na karavanu (markets.md – Dálkové karavany, Panel karavany)', () => {
  // pohled shora: x vpravo, z dolů, výška posouvá nahoru
  const project = (x: number, y: number, z: number): { x: number; y: number } => ({ x, y: z - y });
  const ground = (): number => 0;

  it('vůz, pomocník i člověk cesty vybere celou karavanu; mimo nic', () => {
    const t = scene();
    const nowMs = 1_050_000;
    const [helper] = travellerFigures([t], nowMs).figures;
    expect(helper).toBeDefined();
    expect(pickTraveller([t], nowMs, helper!.x, helper!.z - 1, project, ground)?.key).toBe(
      'caravan:600:0',
    );
    // první vůz – jen kousek za čelem na ose (x ≈ 0)
    expect(pickTraveller([t], nowMs, -3, 0, project, ground)?.key).toBe('caravan:600:0');
    expect(pickTraveller([t], nowMs, 300, 300, project, ground)).toBeNull();
    const leg = sceneTravellers([visit], null, CELL, GATE, NONE)[0]!;
    const [walker] = travellerFigures([leg], nowMs).figures;
    expect(pickTraveller([t, leg], nowMs, walker!.x, walker!.z - 1, project, ground)?.key).toBe(
      'market:v2:7:there',
    );
  });
});

describe('cesty mezi vsemi ve scéně', () => {
  it('cizí výprava k nám – čelo na podílu okna od kraje k brance', () => {
    const [t] = sceneTravellers([visit], null, CELL, GATE, NONE);
    // bez krajiny úsečka od strany předchozí mapy k brance vsi
    expect(t!.path).toEqual([{ x: -960, z: 0 }, GATE]);
    const total = 960 + GATE.x;
    const head = travellerHead(t!, total, 1_050_000);
    expect(head.s).toBeCloseTo(total / 2);
    expect(head.speed).toBeCloseTo(total / 100);
    // vůz (vozka na něm), vedle pomocník, za vozem dva kusy dobytka a jeden člověk pěšky
    const plans = travellerCartPlans([t!]);
    expect(plans).toHaveLength(1);
    expect(plans[0]!.kind).toBe('two-wheel');
    expect(plans[0]!.at(1_050_000).visible).toBe(true);
    const out = travellerFigures([t!], 1_050_000);
    expect(out.figures).toHaveLength(2);
    expect(out.animals).toHaveLength(2);
    expect(out.animals.every((a) => a.species === 'cow' && a.speed > 0)).toBe(true);
    expect(out.moving).toBe(true);
    // všichni jdou za čelem po ose od západu k brance
    for (const f of [...out.figures, ...out.animals]) {
      expect(f.x).toBeLessThan(-960 + total / 2);
      expect(f.hx).toBeGreaterThan(0.99);
    }
    // za koncem okna došli k brance – nikdo není vidět
    expect(travellerFigures([t!], 1_100_000 + 60_000).figures).toHaveLength(0);
    expect(travellerCartPlans([t!])[0]!.at(1_160_000).visible).toBe(false);
  });

  it('od nás ke kraji – z branky po ose ven', () => {
    const away = { ...visit, key: 'v2:people:there', kind: 'people' as const, prev: null };
    const [t] = sceneTravellers(
      [{ ...away, next: { x: 10, y: 11 }, party: { people: 2, carts: 0, cattle: 0, horses: 0 } }],
      null,
      CELL,
      GATE,
      NONE,
    );
    expect(t!.path).toEqual([GATE, { x: 0, z: 960 }]);
    // čelo vyjde z branky, druhý jde za ním – těsně po vjezdu je vidět jen čelo
    expect(travellerFigures([t!], 1_000_100).figures).toHaveLength(1);
    expect(travellerFigures([t!], 1_050_000).figures).toHaveLength(2);
  });

  it('naše výprava v seznamu – nekreslí se dvakrát', () => {
    const own: OwnTravels = { villageId: 'v2', expeditions: new Set([7]) };
    // kreslí ji karavana vlastní výpravy ze stavu vsi
    expect(sceneTravellers([visit], null, CELL, GATE, own)).toEqual([]);
    // jiná výprava téže vsi a výprava cizí vsi se stejným id se kreslí
    expect(sceneTravellers([{ ...visit, expeditionId: 8 }], null, CELL, GATE, own)).toHaveLength(1);
    expect(sceneTravellers([visit], null, CELL, GATE, NONE)).toHaveLength(1);
    // vlastní zásilku kreslí karavana vsi (zásilka v `trade.expeditions`), cizí se kreslí
    const ship = { ...visit, key: 'ship:r1:there', kind: 'shipment' as const };
    delete (ship as Partial<TravellerOnCell>).expeditionId;
    expect(sceneTravellers([ship], null, CELL, GATE, own)).toEqual([]);
    expect(sceneTravellers([ship], null, CELL, GATE, NONE)).toHaveLength(1);
    // lidi na robotě nebo stěhování vlastní scéna nekreslí – kreslí je cesty
    const people = { ...ship, key: 'r2:v1:there', kind: 'people' as const };
    expect(sceneTravellers([people], null, CELL, GATE, own)).toHaveLength(1);
  });

  it('čeká u brodu – stojí na kraji', () => {
    const [t] = sceneTravellers([{ ...visit, waiting: true }], null, CELL, GATE, NONE);
    const out = travellerFigures([t!], 900_000);
    expect(out.figures).toHaveLength(2);
    expect(out.animals).toHaveLength(2);
    expect(out.moving).toBe(false);
    expect(out.figures.every((f) => f.clip === 'idle')).toBe(true);
    expect(out.animals.every((a) => a.speed === 0)).toBe(true);
    // celý zástup je na mapě u západního kraje
    for (const f of [...out.figures, ...out.animals]) {
      expect(f.x).toBeGreaterThanOrEqual(-960);
      expect(f.x).toBeLessThan(-900);
    }
    const plans = travellerCartPlans([t!]);
    expect(plans.every((p) => p.at(900_000).visible && p.at(900_000).speed === 0)).toBe(true);
  });

  it('bez posádky nic, bez branky střed mapy', () => {
    const empty = { ...visit, party: { people: 0, carts: 0, cattle: 0, horses: 2 } };
    expect(sceneTravellers([empty], null, CELL, GATE, NONE)).toEqual([]);
    expect(sceneTravellers([visit], null, CELL, null, NONE)[0]!.path.at(-1)).toEqual({
      x: 0,
      z: 0,
    });
  });
});
