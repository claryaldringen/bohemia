import { describe, expect, it } from 'vitest';
import { cartLength, routeAt, type CartCaravan, type RoutePoint } from '../cart-layout';
import { JourneyCartTrails } from '../journey-carts';
import { journeyFormation, type RiderPose, type SceneJourney } from '../journey-riders';

// Vůz s jídlem za svým hloučkem ve scéně (groups.md – Rozhodnutí plánu 16, Vozy s jídlem; journey.md
// – Vozy s jídlem, Scéna).

const man = (key: string, mounted: boolean): SceneJourney['men'][number] => ({
  key,
  personId: Number(key),
  lord: false,
  mounted,
  wounded: false,
  look: 'man',
  led: false,
});

function journey(over: Partial<SceneJourney> = {}): SceneJourney {
  return {
    journeyId: 'j1:0',
    partyId: 0,
    own: true,
    leader: 'Bořivoj',
    house: 'Kněžičtí',
    tick: 100,
    pos: { x: 0, z: 0 },
    goal: null,
    men: [man('1', false), man('2', false), man('3', false)],
    arrived: true,
    phase: 'out',
    waitDaysLeft: null,
    home: null,
    carts: [{ cartId: 4, kind: 'two-wheel', foodKg: 380 }],
    ...over,
  };
}

/** Muži hloučku čelem na sever (+z) se středem v `pos`, jdoucí rychlostí `speed`. */
function riders(j: SceneJourney, pos: { x: number; z: number }, speed = 0): RiderPose[] {
  return journeyFormation({ ...j, pos }, { x: 0, z: 1 }).map((p) => ({ ...p, speed }));
}

function yokeOf(plan: CartCaravan, nowMs: number): RoutePoint & { visible: boolean } {
  const at = plan.at(nowMs);
  const p = routeAt(plan.routes[at.leg], at.s, { x: 0, z: 0, hx: 0, hz: 1, heading: 0 });
  return { ...p, visible: at.visible };
}

const minZ = (poses: readonly RiderPose[]): number => Math.min(...poses.map((p) => p.z));

describe('JourneyCartTrails – vůz za hloučkem', () => {
  it('stojící hlouček: jho vozu stojí za posledním mužem, vůz čelem jako hlouček', () => {
    const j = journey();
    const shown = riders(j, { x: 0, z: 0 });
    const [plan] = new JourneyCartTrails().plans([j], () => shown);
    expect(plan).toMatchObject({ kind: 'two-wheel', cargo: 'goods' });
    expect(plan).not.toHaveProperty('id');
    const yoke = yokeOf(plan!, 0);
    expect(yoke.visible).toBe(true);
    expect(plan!.at(0).speed).toBe(0);
    expect(Math.abs(yoke.x)).toBeLessThan(0.5);
    expect(yoke.z).toBeLessThan(minZ(shown) - 1);
    expect(yoke.z).toBeGreaterThan(minZ(shown) - 6);
    expect(yoke.hz).toBeCloseTo(1, 3);
  });

  it('hlouček jde: vůz ho následuje po jeho stopě, kola i voli v pohybu', () => {
    const j = journey();
    let shown = riders(j, { x: 0, z: 0 });
    const trails = new JourneyCartTrails();
    const [plan] = trails.plans([j], () => shown);
    yokeOf(plan!, 0);
    // na sever, pak zatočí na východ
    for (let z = 0.5; z <= 20; z += 0.5) {
      shown = riders(j, { x: 0, z }, 1.5);
      yokeOf(plan!, z * 1000);
    }
    for (let x = 0.5; x <= 2; x += 0.5) {
      shown = riders(j, { x, z: 20 }, 1.5);
      yokeOf(plan!, 21_000 + x * 1000);
    }
    const yoke = yokeOf(plan!, 30_000);
    expect(plan!.at(30_000).speed).toBeCloseTo(1.5, 5);
    // vůz ještě jede po severní části stopy (za zatáčkou hloučku)
    expect(Math.abs(yoke.x)).toBeLessThan(1);
    expect(yoke.z).toBeLessThan(20);
    expect(yoke.z).toBeGreaterThan(12);
    expect(yoke.hz).toBeGreaterThan(0.9);
  });

  it('hlouček není na mapě (přešel okraj) – vůz skrytý; skok přes mapu stopu založí znovu', () => {
    const j = journey();
    let shown: RiderPose[] = [];
    const [plan] = new JourneyCartTrails().plans([j], () => shown);
    expect(plan!.at(0).visible).toBe(false);
    shown = riders(j, { x: 0, z: 0 });
    yokeOf(plan!, 1000);
    shown = riders(j, { x: 200, z: 0 });
    const yoke = yokeOf(plan!, 2000);
    // za hloučkem na novém místě, ne v půli cesty
    expect(Math.abs(yoke.x - 200)).toBeLessThan(0.5);
    expect(yoke.z).toBeLessThan(minZ(shown) - 1);
  });

  it('dva vozy hloučku za sebou; prázdný bez nákladu; stopa přežije nový stav hloučku', () => {
    const j = journey({
      carts: [
        { cartId: 4, kind: 'two-wheel', foodKg: 380 },
        { cartId: 5, kind: 'four-wheel', foodKg: 0 },
      ],
    });
    const shown = riders(j, { x: 0, z: 0 });
    const trails = new JourneyCartTrails();
    const [first, second] = trails.plans([j], () => shown);
    expect(second!.cargo).toBe('empty');
    const a = yokeOf(first!, 0);
    const b = yokeOf(second!, 0);
    expect(a.z - b.z).toBeGreaterThan(cartLength('two-wheel'));
    // nový stav ze serveru (jiný takt) – vozy zůstanou, kde byly
    const [again] = trails.plans([{ ...j, tick: 104 }], () => shown);
    expect(yokeOf(again!, 100).z).toBeCloseTo(a.z, 5);
    // hlouček bez vozu – žádný plán
    expect(trails.plans([journey({ carts: undefined })], () => shown)).toEqual([]);
  });
});

describe('vůz bez vozky (groups.md – doplnění 10. 12. 2026)', () => {
  it('hlouček bez mužů: vůz stojí viditelně na místě hloučku, ne skrytý', () => {
    const j = journey({ men: [], pos: { x: 40, z: 25 } });
    const [plan] = new JourneyCartTrails().plans([j], () => []);
    const at = plan!.at(0);
    expect(at.visible).toBe(true);
    expect(at.speed).toBe(0);
    const p = routeAt(plan!.routes[at.leg], at.s, { x: 0, z: 0, hx: 0, hz: 1, heading: 0 });
    expect(Math.hypot(p.x - 40, p.z - 25)).toBeLessThan(15);
  });
});
