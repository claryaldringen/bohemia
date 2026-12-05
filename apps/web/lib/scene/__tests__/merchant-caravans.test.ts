import { describe, expect, it } from 'vitest';
import { CARAVANS, OXEN, type CaravanOnCell } from '@bohemia/game';
import { CARAVAN_GAP_M } from '../caravan';
import {
  MERCHANT_CARTS,
  MERCHANT_HELPERS,
  merchantCartPlans,
  merchantColumnLength,
  merchantFigures,
  merchantHead,
  sceneMerchantCaravans,
  type SceneMerchantCaravan,
} from '../merchant-caravans';

// Karavany kupců ve scéně vsi (docs/code/scene-village.md – Karavany kupců ve scéně): čelo na podílu
// času po ose stezky, řada kupců s koňmi, nic za krajem mapy, čekání u brodu.

const CELL = { x: 10, y: 10 };
const base: CaravanOnCell = {
  key: 'caravan:600:0',
  prev: { x: 9, y: 10 },
  next: { x: 11, y: 10 },
  enterMs: 1_000_000,
  exitMs: 1_100_000,
  waiting: false,
};

function scene(c: Partial<CaravanOnCell> = {}): SceneMerchantCaravan {
  return sceneMerchantCaravans([{ ...base, ...c }], null, CELL)[0]!;
}

describe('karavany kupců ve scéně', () => {
  it('bez krajiny úsečka od strany předchozí mapy ke straně další', () => {
    const path = scene().path;
    expect(path[0]).toEqual({ x: -960, z: 0 });
    expect(path[path.length - 1]).toEqual({ x: 960, z: 0 });
  });

  it('čelo na podílu času po délce osy, rychlost délka / čas', () => {
    const head = merchantHead(base, 1920, 1_050_000);
    expect(head.s).toBeCloseTo(960);
    expect(head.speed).toBeCloseTo(19.2);
  });

  it('vozy: jeden na spřežení zvířat karavany, vozka na voze a pomocník vedle', () => {
    expect(MERCHANT_CARTS).toBe(CARAVANS.animals / OXEN.teamSize);
    expect(MERCHANT_CARTS + MERCHANT_HELPERS).toBe(CARAVANS.people);
    const plans = merchantCartPlans([scene()]);
    expect(plans).toHaveLength(MERCHANT_CARTS);
    const at = plans.map((p) => p.at(1_050_000));
    expect(at.every((a) => a.visible && a.leg === 'out')).toBe(true);
    // vozy za sebou po rozestupu karavany výpravy
    expect(at[0]!.s - at[1]!.s).toBeCloseTo(CARAVAN_GAP_M.cart, 0);
    expect(at[0]!.s).toBeCloseTo(plans[0]!.routes.out.length / 2, -1);
  });

  it('pomocníci jdou vlevo vedle korby svého vozu (sever při jízdě na východ)', () => {
    const out = merchantFigures([scene()], 1_050_000);
    expect(out.figures).toHaveLength(MERCHANT_HELPERS);
    expect(out.animals).toHaveLength(0);
    expect(out.moving).toBe(true);
    expect(out.figures[0]!.z).toBeGreaterThan(0);
    expect(out.figures[0]!.x).toBeLessThan(0);
    expect(out.figures[0]!.hx).toBeCloseTo(1);
  });

  it('před vjezdem a po výjezdu celé karavany nic; těsně po vjezdu jen první vůz', () => {
    const visible = (now: number): number =>
      merchantCartPlans([scene()]).filter((p) => p.at(now).visible).length;
    expect(visible(999_000)).toBe(0);
    expect(visible(1_100_000 + 60_000)).toBe(0);
    expect(visible(1_000_100)).toBe(1);
    expect(merchantFigures([scene()], 1_000_100).figures).toHaveLength(0);
  });

  it('u zatopeného brodu stojí celá karavana na kraji mapy', () => {
    const waiting = scene({ waiting: true });
    const out = merchantFigures([waiting], 900_000);
    expect(out.figures).toHaveLength(MERCHANT_HELPERS);
    expect(out.moving).toBe(false);
    expect(out.figures.every((f) => f.clip === 'idle')).toBe(true);
    const plans = merchantCartPlans([waiting]);
    expect(plans.every((p) => p.at(900_000).visible && p.at(900_000).speed === 0)).toBe(true);
    expect(merchantColumnLength()).toBeGreaterThan((MERCHANT_CARTS - 1) * CARAVAN_GAP_M.cart);
  });

  it('den ve vsi: čelo dojede k zastávce, stojí `stayMs` a zbytek osy dojede v čase, co zbývá', () => {
    // bez krajiny zastávka v půli osy; 100 s na mapě, z toho 40 s ve vsi – jede 60 s
    const stay = scene({ stayMs: 40_000 });
    expect(stay.stopS).toBeCloseTo(960);
    const at = (now: number): { s: number; speed: number } =>
      merchantHead(stay, 1920, now, stay.stopS);
    expect(at(1_015_000).s).toBeCloseTo(480);
    expect(at(1_015_000).speed).toBeCloseTo(32);
    expect(at(1_030_000)).toEqual({ s: 960, speed: 0 });
    expect(at(1_069_999)).toEqual({ s: 960, speed: 0 });
    expect(at(1_085_000).s).toBeCloseTo(1440);
    const out = merchantFigures([stay], 1_050_000);
    expect(out.moving).toBe(false);
    expect(out.figures.every((f) => f.clip === 'idle')).toBe(true);
    expect(merchantCartPlans([stay]).every((p) => p.at(1_050_000).speed === 0)).toBe(true);
  });
});
