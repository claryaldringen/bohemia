import { describe, expect, it } from 'vitest';
import { CARAVANS, type CaravanOnCell } from '@bohemia/game';
import {
  MERCHANT_GAP_M,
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

  it('v polovině cesty celá řada – kupci a koně, čelo uprostřed mapy směrem na východ', () => {
    const out = merchantFigures([scene()], 1_050_000);
    expect(out.figures).toHaveLength(CARAVANS.people);
    expect(out.animals).toHaveLength(CARAVANS.animals);
    expect(out.moving).toBe(true);
    const lead = out.figures[0]!;
    expect(lead.x).toBeCloseTo(0);
    expect(lead.hx).toBeCloseTo(1);
    expect(out.figures[1]!.x).toBeCloseTo(-MERCHANT_GAP_M);
    // kůň vpravo od kupce (jih při chůzi na východ)
    expect(out.animals[0]!.z).toBeLessThan(0);
  });

  it('před vjezdem a po výjezdu celé řady nic; těsně po vjezdu jen čelo', () => {
    expect(merchantFigures([scene()], 999_000).figures).toHaveLength(0);
    expect(merchantFigures([scene()], 1_100_000 + 60_000).figures).toHaveLength(0);
    expect(merchantFigures([scene()], 1_000_100).figures).toHaveLength(1);
  });

  it('u zatopeného brodu stojí celá řada na kraji mapy', () => {
    const out = merchantFigures([scene({ waiting: true })], 900_000);
    expect(out.figures).toHaveLength(CARAVANS.people);
    expect(out.moving).toBe(false);
    expect(out.figures.every((f) => f.clip === 'idle')).toBe(true);
    expect(out.figures[0]!.x).toBeCloseTo(-960 + merchantColumnLength());
  });
});
