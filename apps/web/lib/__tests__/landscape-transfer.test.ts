import { describe, it, expect } from 'vitest';
import {
  CURRENT_LAYER_VERSIONS,
  defaultAsset,
  generateLandscape,
  generateObstacles,
  INITIAL_LAYER_VERSIONS,
  OBSTACLE_SOURCES,
  obstaclesOf,
  PREMIUM_LAYER_VERSION,
  premiumFeaturesOf,
  promontoriesOf,
  riverCenterlines,
  skeletonFeaturesOf,
  transferPrecision,
  type Landscape,
  type ObstacleLayer,
  type PremiumAsset,
  type SkeletonSlice,
} from '@bohemia/game';
import { decodeLandscape, encodeLandscape } from '../landscape-transfer';

describe('přenos krajiny ze serveru do prohlížeče', () => {
  const landscape = generateLandscape(1);

  it('encode → decode zachová povrch a úrodnost přesně a výšky s chybou ≤ 0,005 m', () => {
    const decoded = decodeLandscape(encodeLandscape(landscape));
    expect(decoded.size).toBe(landscape.size);
    expect(decoded.cellSizeM).toBe(landscape.cellSizeM);
    expect(decoded.villageSite).toEqual(landscape.villageSite);
    expect(decoded.surface).toEqual(landscape.surface);
    expect(decoded.fertility).toEqual(landscape.fertility);
    let worst = 0;
    for (let i = 0; i < landscape.heights.length; i++) {
      worst = Math.max(worst, Math.abs(decoded.heights[i]! - landscape.heights[i]!));
    }
    // Půl centimetru ze zaokrouhlení plus nepřesnost Float32 (výšky do ~40 m → ~4e-6 m).
    expect(worst).toBeLessThanOrEqual(0.005 + 1e-5);
  });

  it('přenese osu potoka – polohu, šířky břehů, hladinu a mělčiny', () => {
    const decoded = decodeLandscape(encodeLandscape(landscape));
    expect(decoded.stream).toHaveLength(landscape.stream.length);
    landscape.stream.forEach((p, k) => {
      const q = decoded.stream[k]!;
      expect(q.x).toBeCloseTo(p.x, 4);
      expect(q.y).toBeCloseTo(p.y, 4);
      expect(q.halfWidthLeft).toBeCloseTo(p.halfWidthLeft, 4);
      expect(q.halfWidthRight).toBeCloseTo(p.halfWidthRight, 4);
      expect(q.level).toBeCloseTo(p.level, 4);
      expect(q.shallow).toBe(p.shallow);
    });
  });

  it('zakódovaná krajina má po JSON.stringify méně než 150 kB', () => {
    expect(JSON.stringify(encodeLandscape(landscape)).length).toBeLessThan(150_000);
  });

  it('prohlížeč dostane přesně krajinu s přesností transferPrecision (i se seedem překážek)', () => {
    const decoded = decodeLandscape(encodeLandscape(landscape));
    const expected = transferPrecision(landscape);
    expect(decoded.heights).toEqual(expected.heights);
    expect(decoded.stream).toEqual(expected.stream);
    expect(decoded.obstacleLayer).toEqual(landscape.obstacleLayer);
  });

  it('vrstva překážek vygenerovaná v prohlížeči je přesně ta ze serveru', () => {
    const server = generateObstacles(landscape);
    const browser = generateObstacles(decodeLandscape(encodeLandscape(landscape)));
    const columns = ['id', 'x', 'z', 'kind', 'look', 'rotation', 'scale', 'impostor'] as const;
    const differences = (a: ObstacleLayer, b: ObstacleLayer): number => {
      let count = Math.abs(a.count - b.count);
      for (const key of columns) {
        for (let i = 0; i < Math.min(a.count, b.count); i++) if (a[key][i] !== b[key][i]) count++;
      }
      return count;
    };
    expect(browser.count).toBeGreaterThan(40_000);
    expect(differences(browser, server)).toBe(0);
  });

  it('týž přenos dekóduje na týž objekt – scéna i rozhraní sdílí krajinu a její překážky', () => {
    const transfer = encodeLandscape(landscape);
    expect(decodeLandscape(transfer)).toBe(decodeLandscape(transfer));
    expect(decodeLandscape(encodeLandscape(landscape))).not.toBe(decodeLandscape(transfer));
  });
});

describe('přenos krajiny se skalami u potoka (terén 2)', () => {
  // Seed 16: ostrožna nad zaříznutým meandrem, skalní stěny, skály a suť ve vrstvě překážek 2.
  const rocky = generateLandscape(16);

  it('přenese výšky stěn u potoka (Float32) a ostrožny', () => {
    const transfer = encodeLandscape(rocky);
    expect(transfer.banks).toBeDefined();
    const decoded = decodeLandscape(transfer);
    expect(decoded.stream).toEqual(transferPrecision(rocky).stream);
    expect(decoded.stream.some((p) => (p.bankLeft ?? 0) > 3)).toBe(true);
    expect(promontoriesOf(decoded)).toEqual(promontoriesOf(rocky));
    expect(promontoriesOf(decoded)).toHaveLength(1);
  });

  it('prohlížeč vygeneruje přesně tytéž skály a suť na stěnách jako server', () => {
    const server = generateObstacles(rocky);
    const browser = generateObstacles(decodeLandscape(encodeLandscape(rocky)));
    const cliffRocks = [...server.id].filter(
      (id) => Math.floor(id / 4_194_304) === OBSTACLE_SOURCES.cliffRock,
    );
    expect(cliffRocks.length).toBeGreaterThan(50);
    expect(browser.count).toBe(server.count);
    for (const key of ['id', 'x', 'z', 'kind', 'look', 'rotation', 'scale'] as const) {
      expect(browser[key]).toEqual(server[key]);
    }
  });

  it('krajina terénu 1 jde přenosem jako dřív – bez výšek stěn a ostrožen', () => {
    const plain = generateLandscape(16, INITIAL_LAYER_VERSIONS);
    const transfer = encodeLandscape(plain);
    expect('banks' in transfer).toBe(false);
    expect('promontories' in transfer).toBe(false);
    const decoded = decodeLandscape(transfer);
    expect(decoded.stream.every((p) => !('bankLeft' in p))).toBe(true);
    expect('promontories' in decoded).toBe(false);
  });
});

describe('přenos prémiové krajiny', () => {
  // Přijatá krajina – pokus bez kontroly pásma by prvky typu mít nemusel.
  const premium = generateLandscape(42, CURRENT_LAYER_VERSIONS, 'mountain-pass');

  it('přenos nese prémiový typ', () => {
    const transfer = encodeLandscape(premium);
    expect(transfer.premium).toBe('mountain-pass');
    expect(decodeLandscape(transfer).premium).toBe('mountain-pass');
  });

  it('prohlížeč dostane stejnou prémiovou krajinu – prvky typu i vrstvu překážek', () => {
    const decoded = decodeLandscape(encodeLandscape(premium));
    // Prvky musí existovat – jinak by se porovnávalo null s null.
    expect(premiumFeaturesOf(premium)).not.toBeNull();
    expect(premiumFeaturesOf(decoded)).toEqual(premiumFeaturesOf(premium));
    const server = obstaclesOf(premium);
    const browser = obstaclesOf(decoded);
    expect(browser.count).toBe(server.count);
    for (const key of ['id', 'x', 'z', 'kind', 'look', 'rotation', 'scale', 'impostor'] as const) {
      expect(browser[key]).toEqual(server[key]);
    }
  });

  /** Průměrná mapa s assety (jako vývojová stránka – parametr `assets`). */
  const withAssets = (...assets: PremiumAsset[]): Landscape =>
    generateLandscape(42, CURRENT_LAYER_VERSIONS, undefined, null, assets.map(defaultAsset));

  // Typy s řekou: osa řeky jde přenosem ve Float32 jako osa potoka (i s výškami stěn).
  for (const type of ['confluence'] as const) {
    it(`${type} – přenos nese osu řeky, prohlížeč dostane stejné prvky i vrstvu překážek`, () => {
      const server = generateLandscape(42, CURRENT_LAYER_VERSIONS, type);
      expect(server.river?.length).toBeGreaterThan(100);
      const transfer = encodeLandscape(server);
      expect(transfer.river).toBeDefined();
      const decoded = decodeLandscape(transfer);
      expect(decoded.river).toEqual(transferPrecision(server).river);
      expect(decoded.promontories).toEqual(server.promontories);
      expect(premiumFeaturesOf(server)).not.toBeNull();
      expect(premiumFeaturesOf(decoded)).toEqual(premiumFeaturesOf(server));
      const a = obstaclesOf(server);
      const b = obstaclesOf(decoded);
      expect(b.count).toBe(a.count);
      for (const key of ['id', 'x', 'z', 'kind', 'look', 'rotation', 'scale'] as const) {
        expect(b[key]).toEqual(a[key]);
      }
    });
  }

  it('assety jdou přenosem s velikostí; neznámý asset prohlížeč zahodí', () => {
    const server = withAssets('iron-ore', 'clay');
    expect(server.assets?.map((a) => a.asset)).toEqual(['iron-ore', 'clay']);
    const transfer = encodeLandscape(server);
    expect(transfer.assets).toEqual(server.assets);
    expect(decodeLandscape(transfer).assets).toEqual(server.assets);
    const stale = { ...transfer, assets: [...transfer.assets!, { asset: 'salt', size: 1 }] };
    expect(decodeLandscape(stale).assets).toEqual(server.assets);
  });

  it('zlatonosný potok, rudiště a hliniště – prohlížeč dostane stejné prvky', () => {
    for (const asset of ['gold-placers', 'iron-ore', 'clay'] as const) {
      const server = withAssets(asset);
      expect(premiumFeaturesOf(server), asset).not.toBeNull();
      expect(premiumFeaturesOf(decodeLandscape(encodeLandscape(server))), asset).toEqual(
        premiumFeaturesOf(server),
      );
    }
  });

  // Assety, které mění vrstvu překážek (rozmisťovače čtou assety krajiny): brtě, skály lomu
  // a rudné výchozy žíly.
  for (const asset of ['bee-trees', 'quarry', 'gold'] as const) {
    it(`${asset} – prohlížeč dostane stejné prvky i vrstvu překážek jako server`, () => {
      const server = withAssets(asset);
      const decoded = decodeLandscape(encodeLandscape(server));
      expect(premiumFeaturesOf(server)).not.toBeNull();
      expect(premiumFeaturesOf(decoded)).toEqual(premiumFeaturesOf(server));
      const a = obstaclesOf(server);
      const b = obstaclesOf(decoded);
      expect(b.count).toBe(a.count);
      for (const key of [
        'id',
        'x',
        'z',
        'kind',
        'look',
        'rotation',
        'scale',
        'impostor',
      ] as const) {
        expect(b[key]).toEqual(a[key]);
      }
    });
  }

  it('průměrná krajina jde přenosem bez typu a assetů', () => {
    const transfer = encodeLandscape(generateLandscape(42));
    expect('premium' in transfer).toBe(false);
    expect('assets' in transfer).toBe(false);
    expect('assets' in decodeLandscape(transfer)).toBe(false);
    expect('river' in transfer).toBe(false);
    expect('river' in decodeLandscape(transfer)).toBe(false);
    expect('premium' in decodeLandscape(transfer)).toBe(false);
    expect(premiumFeaturesOf(decodeLandscape(transfer))).toBeNull();
  });
});

describe('přenos mapy z kostry světa – víc řek a výřez', () => {
  const SKELETON_VERSIONS = { ...CURRENT_LAYER_VERSIONS, skeleton: 1 } as const;
  // Soutok řek jako v testu pásma map s řekou kostry (`skeleton/__tests__/skeleton-band.ts`).
  const confluence: SkeletonSlice = {
    world: 1,
    rivers: [
      { side: 'N', at: 50, widthM: 40, flow: 'in' },
      { side: 'E', at: 64, widthM: 25, flow: 'in' },
      { side: 'S', at: 80, widthM: 45, flow: 'out' },
    ],
    trails: [{ side: 'W', at: 40 }],
  };
  const server = generateLandscape(1, SKELETON_VERSIONS, undefined, confluence);

  it('přenos nese osy obou řek (Float32 i s výškami stěn) a výřez kostry', () => {
    // dvě řeky kostry, za nimi slepá ramena a ostrůvky (`riverArms`)
    const arms = server.riverArms?.length ?? 0;
    expect(arms).toBeGreaterThan(0);
    expect(server.rivers).toHaveLength(2 + arms);
    const transfer = encodeLandscape(server);
    expect(transfer.rivers).toHaveLength(2 + arms);
    expect('river' in transfer).toBe(false);
    expect(transfer.skeleton).toEqual(confluence);
    const decoded = decodeLandscape(transfer);
    expect(decoded.rivers).toEqual(transferPrecision(server).rivers);
    expect(decoded.riverArms).toEqual(server.riverArms);
    expect(decoded.skeleton).toEqual(server.skeleton);
    expect(transferPrecision(decoded)).toEqual(transferPrecision(server));
    // stezka kostry (route, křižovatky, konce) vychází v prohlížeči stejně jako na serveru
    expect(skeletonFeaturesOf(decoded)).toEqual(skeletonFeaturesOf(server));
    expect(JSON.stringify(transfer).length).toBeLessThan(150_000);
  });

  it('prohlížeč vygeneruje přesně tutéž vrstvu překážek jako server (břehy obou řek)', () => {
    const decoded = decodeLandscape(encodeLandscape(server));
    const a = obstaclesOf(server);
    const b = obstaclesOf(decoded);
    expect(b.count).toBe(a.count);
    for (const key of ['id', 'x', 'z', 'kind', 'look', 'rotation', 'scale', 'impostor'] as const) {
      expect(b[key]).toEqual(a[key]);
    }
    // vrstva počítá s oběma řekami – v ose přítoku žádný strom
    const trib = riverCenterlines(server)[1]!;
    const mid = trib.points[Math.floor(trib.points.length / 2)]!;
    for (let k = 0; k < a.count; k++) {
      const d = Math.hypot(a.x[k]! - mid.x, a.z[k]! - mid.z);
      expect(d).toBeGreaterThan(Math.min(mid.halfLeft, mid.halfRight) - 1);
    }
  });

  it('prémie na kostře (premium: 2) – prohlížeč najde tytéž prvky typu jako server', () => {
    const PREMIUM2 = { ...SKELETON_VERSIONS, premium: PREMIUM_LAYER_VERSION } as const;
    const river: SkeletonSlice = {
      world: 1,
      rivers: [
        { side: 'N', at: 60, widthM: 35, flow: 'in' },
        { side: 'S', at: 70, widthM: 35, flow: 'out' },
      ],
      trails: [],
    };
    const trails = [
      { side: 'W', at: 40 },
      { side: 'E', at: 90 },
    ] as const;
    const ford: SkeletonSlice = { ...river, trails };
    const trail: SkeletonSlice = { world: 1, rivers: [], trails };
    for (const [type, slice] of [
      ['confluence', river],
      ['meander-spur', ford],
      ['mountain-pass', trail],
    ] as const) {
      const premium = generateLandscape(1, PREMIUM2, type, slice);
      const features = premiumFeaturesOf(premium);
      expect(features?.type).toBe(type);
      const decoded = decodeLandscape(encodeLandscape(premium));
      expect(decoded.premium).toBe(type);
      // průsmyk nese své assety (rudiště, lom, zlato, honitba, brtě) – prvky i z nich
      expect(decoded.assets).toEqual(premium.assets);
      expect(premiumFeaturesOf(decoded)).toEqual(features);
    }
  });

  it('krajina bez řek kostry jde přenosem jako dřív – bez řek a výřezu', () => {
    const transfer = encodeLandscape(generateLandscape(1));
    expect('rivers' in transfer).toBe(false);
    expect('skeleton' in transfer).toBe(false);
    const decoded = decodeLandscape(transfer);
    expect('rivers' in decoded).toBe(false);
    expect('skeleton' in decoded).toBe(false);
  });
});
