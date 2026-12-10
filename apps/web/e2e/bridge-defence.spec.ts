import { spawn, type ChildProcess } from 'node:child_process';
import path from 'node:path';
import { test, expect, type Page } from '@playwright/test';
import {
  bridgeValue,
  defenderRoster,
  marchGrid,
  obstaclesOf,
  placementVillageOf,
  villageGate,
  type Bridge,
  type ExpeditionView,
  type ExpeditionVisitor,
  type GridCell,
  type JourneyState,
  type Person,
  type Pos,
} from '@bohemia/game';
import { E2E_ENV } from '../playwright.config';
import { bridgeSite, farSideCell, riverMap, villageOnCell } from './bridge-helpers';
import { useUniqueClientIp } from './helpers';
import {
  journeyScene,
  placedJourney,
  screenOf,
  selectPeople,
  sendSelected,
  villageWithMen,
} from './journey-helpers';
import {
  changeVillageState,
  found,
  newPlayer,
  query,
  readyScene,
  seat,
  villageIdOf,
  villageSpots,
  villageState,
  villageStateById,
  withBuiltFirstDwelling,
  type Seat,
} from './village-helpers';

// Obrana mostu správcem (groups.md, řádky 36–38 – Martin 8. 12. 2026; plán 2026-12-10-bridge-defence –
// Úloha 7), hra s workerem: skupina vojvody A (3 muži) stojí na mapě vsi B u jejího dřevěného mostu
// přes řeku a dostane tlačítkem Útok most. Vojvoda B je pryč (zápis `away`) – za ves rozhoduje
// správce hned. Ves má 6 ozbrojených mužů doma (víc než 1,5× síla sekáčů). Most má hodnotu, čekají-li
// se po něm posily (muži Ochrany na cestě ze vsi na políčku za mostem): správce pošle muže jako
// skupinu hráče B s Útokem na sekáče, ve scéně A je u mostu boj a most nepadne. Bez posil a bez cesty
// útěku přes most správce most nebrání – nikoho na most nepošle a most padne (zrychlené sekání jako
// v bridge-attack.spec.ts). Ženy B před skupinou A utečou do lesa jednotkami (ves se brání –
// varování), takže výprava hráče B vznikne v obou případech; obránci mostu jsou jen v prvním.

const WORKER_DIR = path.join(import.meta.dirname, '../../worker');
let worker: ChildProcess | null = null;
let output = '';
let exited: Promise<number | null> = Promise.resolve(null);

test.describe.configure({ mode: 'serial', timeout: 900_000 });

test.beforeAll(async () => {
  await query('TRUNCATE "user" CASCADE', []);
  const child = spawn(process.execPath, ['--import', 'tsx', 'src/main.ts'], {
    cwd: WORKER_DIR,
    env: { ...process.env, ...E2E_ENV, WORKER_IDLE_MS: '300', WORKER_LOG: 'info' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  worker = child;
  exited = new Promise((resolve) => child.once('exit', (code) => resolve(code)));
  child.stdout.on('data', (chunk: Buffer) => (output += chunk.toString()));
  child.stderr.on('data', (chunk: Buffer) => (output += chunk.toString()));
  await expect.poll(() => output, { timeout: 30_000 }).toContain('start –');
});

test.afterAll(async () => {
  if (!worker) return;
  // test zastavený uprostřed (worker stojí – SIGSTOP) – jinak by SIGTERM nedošel
  worker.kill('SIGCONT');
  worker.kill('SIGTERM');
  const code = await Promise.race([
    exited,
    new Promise<'timeout'>((resolve) => setTimeout(() => resolve('timeout'), 30_000)),
  ]);
  if (code === 'timeout') worker.kill('SIGKILL');
  expect(code, output).toBe(0);
});

/** Stav běžící výpravy hráče ze sídla `settlementId` (kontrolní bod); žádná – null. */
async function journeyOf(settlementId: string): Promise<JourneyState | null> {
  const [row] = await query<{ state: JourneyState }>(
    `SELECT c.state FROM journey j
       JOIN journey_checkpoint c ON c.journey_id = j.id
       JOIN settlement s ON s.owner_id = j.player_id
     WHERE s.id = $1 AND j.status = 'active'`,
    [settlementId],
  );
  return row?.state ?? null;
}

/** Poslední stav výpravy hráče ze sídla `settlementId` – i skončené; žádná – null. */
async function lastJourneyOf(settlementId: string): Promise<JourneyState | null> {
  const [row] = await query<{ state: JourneyState }>(
    `SELECT c.state FROM journey j
       JOIN journey_checkpoint c ON c.journey_id = j.id
       JOIN settlement s ON s.owner_id = j.player_id
     WHERE s.id = $1 ORDER BY j.created_at DESC LIMIT 1`,
    [settlementId],
  );
  return row?.state ?? null;
}

/**
 * Počet obránců mostu (`JourneyMember.defence`) ve výpravách (i skončených) hráče ze sídla
 * `settlementId`.
 */
async function bridgeDefenders(settlementId: string): Promise<number> {
  const [row] = await query<{ n: number }>(
    `SELECT count(*)::int AS n FROM journey j
       JOIN journey_checkpoint c ON c.journey_id = j.id
       JOIN settlement s ON s.owner_id = j.player_id,
       jsonb_array_elements(c.state->'members') m
     WHERE s.id = $1 AND m ? 'defence'`,
    [settlementId],
  );
  return row?.n ?? 0;
}

/** Takt prvního záměru Útoku na most ve výpravě hráče ze sídla `settlementId`; žádný – null. */
async function bridgeAttackTick(settlementId: string): Promise<number | null> {
  const [row] = await query<{ tick: string }>(
    `SELECT i.tick FROM journey_intent i
       JOIN journey j ON j.id = i.journey_id
       JOIN settlement s ON s.owner_id = j.player_id
     WHERE s.id = $1 AND i.body->>'kind' = 'attack' AND i.body->'target'->>'kind' = 'bridge'
     ORDER BY i.tick, i.seq LIMIT 1`,
    [settlementId],
  );
  return row ? Number(row.tick) : null;
}

/** Klíče staveb, které výprava hráče ví o mapě, kde stojí její první hlouček (`/api/journey`). */
async function seenKeys(page: Page): Promise<string[]> {
  const body = await page.evaluate(async () => {
    const response = await fetch('/api/journey', { cache: 'no-store' });
    return (await response.json()) as { views?: unknown };
  });
  const view = ((body.views ?? []) as ExpeditionView[])[0];
  const cell = view?.parties[0]?.groups[0]?.cell;
  const seen = view && cell ? view.seen[`${cell.x},${cell.y}`] : undefined;
  return seen?.parts.map((p) => p.key) ?? [];
}

/** Cizí skupiny na mapě `cell` v dohledu hloučků hráče (`/api/journey?visitors=x,y`). */
async function visitorsOn(page: Page, cell: GridCell): Promise<ExpeditionVisitor[]> {
  const body = await page.evaluate(async (at) => {
    const response = await fetch(`/api/journey?visitors=${at}`, { cache: 'no-store' });
    return (await response.json()) as { visitors?: unknown };
  }, `${cell.x},${cell.y}`);
  return (body.visitors ?? []) as ExpeditionVisitor[];
}

/** Políčko sídla na mapě světa. */
async function cellOf(settlementId: string): Promise<GridCell> {
  const [cell] = await query<GridCell>(
    'SELECT grid_x AS x, grid_y AS y FROM settlement WHERE id = $1',
    [settlementId],
  );
  return cell!;
}

/**
 * Zastaví worker (SIGSTOP) mimo uložení kontrolního bodu výpravy hráče ze sídla `settlementId` (jako
 * group-raid.spec.ts) – test pak bod zapíše bez souběhu a prohlížeč čte stav, který stojí. Dotaz
 * odeslaný těsně před zastavením databáze ještě dokončí – zkouší se proto až po chvíli.
 */
async function pauseWorker(settlementId: string): Promise<void> {
  for (;;) {
    worker?.kill('SIGSTOP');
    await new Promise((resolve) => setTimeout(resolve, 300));
    const free = await query(
      `SELECT 1 FROM journey_checkpoint c
         JOIN journey j ON j.id = c.journey_id
         JOIN settlement s ON s.owner_id = j.player_id
       WHERE s.id = $1 FOR SHARE OF c, j NOWAIT`,
      [settlementId],
    ).then(
      () => true,
      () => false,
    );
    if (free) return;
    worker?.kill('SIGCONT');
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
}

/** Ves B na mapě s řekou: dřevěný most, 6 ozbrojených mužů doma a vojvoda pryč. */
interface RiverVillage {
  seat: Seat;
  villageId: string;
  cell: GridCell;
  bridge: Pick<Bridge, 'id' | 'ends'>;
  /** Branka dvorce (`villageGate`) – odtud obránci vyjdou. */
  gate: Pos;
  /** Konec mostu blíž vsi a střed mostovky. */
  end: readonly [number, number];
  mid: Pos;
}

/**
 * Hráč B na mapě s řekou kostry založí ves; zápisem: dostavěný dvorec (branka), dva muži rodu navíc
 * (se čtyřmi syny zakladatele 6 ozbrojených mužů doma), vojvoda pryč (`away` – za ves rozhoduje
 * správce hned, war.md – Hráč ve vsi a mimo ni), hotový dřevěný most přes řeku u vsi (stavbu
 * pokrývá bridges.spec.ts) a konec ochrany nového rodu (jinak by Útok odmítla). Prohlížeč B se pak
 * zavře – hra B dál běží jen ve workeru.
 */
async function riverVillage(b: Page, prefix: string): Promise<RiverVillage> {
  const { email } = await newPlayer(b, prefix);
  await riverMap(email);
  await b.reload();
  await expect(readyScene(b)).toBeVisible({ timeout: 150_000 });
  const s = await seat(email);
  const dwelling = villageSpots(s.landscape).dwelling;
  await found(b, dwelling, 'Vratislav');
  await query(
    `UPDATE house SET created_at = now() - interval '60 days', placed_at = now() - interval '60 days'
     WHERE ended_at IS NULL AND player_id = (SELECT owner_id FROM settlement WHERE id = $1)`,
    [s.settlementId],
  );
  let bridge = null as Pick<Bridge, 'id' | 'ends'> | null;
  const state = await changeVillageState(s.settlementId, (before) => {
    const st = withBuiltFirstDwelling(before);
    const lordId = st.dynasty!.lordId!;
    const lord = st.people.find((p) => p.id === lordId)!;
    const site = bridgeSite(s.landscape, placementVillageOf(st, st.lastDay), dwelling);
    const man = (id: number, name: string): Person => ({
      id,
      bornDay: st.lastDay - 22 * 366,
      dwellingId: lord.dwellingId,
      sex: 'male',
      line: true,
      name,
    });
    bridge = { id: st.nextId + 2, ends: site.span.ends };
    return {
      ...st,
      nextId: st.nextId + 3,
      people: [
        ...st.people.map((p) =>
          p.id === lordId
            ? { ...p, away: { kind: 'craft' as const, untilDay: st.lastDay + 365 } }
            : p,
        ),
        man(st.nextId, 'Ctibor'),
        man(st.nextId + 1, 'Neklan'),
      ],
      bridges: [
        {
          id: bridge.id,
          kind: 'wood',
          ends: site.span.ends,
          ...(site.span.over ? { over: site.span.over } : {}),
          builtDay: st.lastDay - 5,
        },
      ],
    };
  });
  // 6 ozbrojených mužů doma (vojvoda pryč): čtyři synové zakladatele a dva muži rodu
  const armed = defenderRoster(state, state.lastDay).filter((d) => d.armed);
  expect(armed).toHaveLength(6);
  const ends = bridge!.ends;
  const gate = villageGate(state, s.landscape);
  const d = (e: readonly [number, number]): number => Math.hypot(e[0] - gate.x, e[1] - gate.z);
  return {
    seat: s,
    villageId: await villageIdOf(s.settlementId),
    cell: await cellOf(s.settlementId),
    bridge: bridge!,
    gate,
    end: d(ends[0]) <= d(ends[1]) ? ends[0] : ends[1],
    mid: { x: (ends[0][0] + ends[1][0]) / 2, z: (ends[0][1] + ends[1][1]) / 2 },
  };
}

/**
 * Hodnota mostu vsi B tak, jak ji spočte správce (`bridgeValue` nad mřížkou pochodu mapy vsi s mostem;
 * hradiště ve světě e2e není, vlastní útočiště ves nemá) – s posilami z políček `from`.
 */
async function valueOf(
  v: RiverVillage,
  from: readonly GridCell[],
): Promise<{ escape: boolean; reinforcements: boolean }> {
  const state = await villageState(v.seat.settlementId);
  const grid = marchGrid(v.seat.landscape, obstaclesOf(v.seat.landscape), state, {
    day: state.lastDay,
  });
  return bridgeValue({
    grid,
    ends: v.bridge.ends,
    cell: v.cell,
    gate: v.gate,
    hillfortToward: null,
    ownRefuge: false,
    reinforcements: from.map((cell) => ({ cell })),
  });
}

/**
 * Skupina A (vojvoda a dva muži) vyrazí; zápisem do bodu výjezdu se ocitne na mapě B na břehu 15 m od
 * konce mostu směrem ke vsi a most vidí. Pak klik na portrét v liště (cizí mapa), tlačítko Útok a klik
 * na mostovku – kliká se jen, dokud záměr Útoku na most neodešel (jako group-raid.spec.ts); čeká se,
 * až výprava záměr zpracuje (takt bodu dojde k taktu záměru). Uložený bod s Útokem na most se čekat
 * nedá: správce rozhoduje v témže taktu a obránci sekáče napadnou za pár taktů – napadená skupina
 * vlastní útok ukončí (`engage`).
 */
async function attackBridge(
  a: Page,
  A: Awaited<ReturnType<typeof villageWithMen>>,
  B: RiverVillage,
): Promise<void> {
  await selectPeople(a, [A.lordId, ...A.menIds]);
  await sendSelected(a, { x: A.dwelling.x + 45, z: A.dwelling.z });
  const toVillage = Math.hypot(B.gate.x - B.end[0], B.gate.z - B.end[1]);
  const start = {
    x: B.end[0] + ((B.gate.x - B.end[0]) / toVillage) * 15,
    z: B.end[1] + ((B.gate.z - B.end[1]) / toVillage) * 15,
  };
  const placed = { tick: null as number | null };
  await expect
    .poll(
      async () => {
        if (!(await placedJourney(A.seat.settlementId, B.cell, start, placed))) return false;
        return (await seenKeys(a)).includes(`bridge:${B.bridge.id}`);
      },
      { timeout: 180_000, intervals: [2000], message: output },
    )
    .toBe(true);

  const foreign = a.getByTestId('foreign-scene');
  await expect
    .poll(
      async () => {
        if ((await foreign.count()) === 0) await a.getByTestId('lord-away-badge').click();
        return foreign.getAttribute('data-cell', { timeout: 5000 }).catch(() => null);
      },
      { timeout: 90_000, intervals: [3000] },
    )
    .toBe(`${B.cell.x},${B.cell.y}`);
  await expect(readyScene(a)).toBeVisible({ timeout: 150_000 });
  await a.evaluate(([x, z]) => window.__bohemiaE2E!.moveCameraTo!(x!, z!, 60), [B.mid.x, B.mid.z]);
  await expect
    .poll(() => a.evaluate(() => window.__bohemiaE2E!.foreignVillage!().bridges), {
      timeout: 60_000,
    })
    .toEqual([{ id: B.bridge.id, gone: null }]);

  const attack = a.getByTestId('expedition-attack');
  await expect(attack).toBeEnabled({ timeout: 60_000 });
  await expect
    .poll(
      async () => {
        const sent = await bridgeAttackTick(A.seat.settlementId);
        if (sent !== null) return ((await journeyOf(A.seat.settlementId))?.tick ?? 0) >= sent;
        if ((await attack.getAttribute('aria-pressed')) !== 'true') await attack.click();
        const at = await screenOf(a, B.mid.x, B.mid.z);
        await a.mouse.click(at.x, at.y);
        return false;
      },
      { timeout: 180_000, intervals: [3000], message: output },
    )
    .toBe(true);
}

/** Rozhodnutí správce o mostu vsi B ve výpravě A (`AlarmVillage.bridges`); dosud žádné – null. */
async function decisionOf(
  settlementId: string,
  B: RiverVillage,
): Promise<{ defend: boolean; people?: number[] } | null> {
  const village = (await journeyOf(settlementId))?.alarm?.villages.find(
    (v) => v.villageId === B.villageId,
  );
  return village?.bridges?.find((b) => b.bridgeId === B.bridge.id) ?? null;
}

test('správce brání most s posilami za ním: 6 mužů vyjde na sekáče, ve scéně boj, most nepadne', async ({
  browser,
}) => {
  const ctxs = await Promise.all([browser.newContext(), browser.newContext()]);
  for (const ctx of ctxs) await useUniqueClientIp(ctx);
  const [a, b] = (await Promise.all(ctxs.map((ctx) => ctx.newPage()))) as [Page, Page];
  for (const page of [a, b]) await page.route('**/models/**', (route) => route.abort());
  // hráči po sobě – souběžné umístění dvou sídel na mapu světa může zvolit totéž políčko
  const A = await villageWithMen(a, 'obranaa', 'Bořivoj');
  const B = await riverVillage(b, 'obranab');
  await ctxs[1]!.close();

  // posily: muži Ochrany na cestě do B (příjezd za 30 dní) ze vsi na políčku za mostem – vzor
  // `sendMen` (událost `guests-arrive` ve schránce B); bez nich by most hodnotu neměl
  const far = farSideCell(B.bridge, B.gate, B.cell);
  expect(await valueOf(B, [])).toEqual({ escape: false, reinforcements: false });
  expect(await valueOf(B, [far])).toEqual({ escape: false, reinforcements: true });
  const fromId = await villageOnCell(B.seat.settlementId, far, 'Lhota');
  const guest = (await villageStateById(fromId)).people.find((p) => p.sex === 'male')!;
  const arrival = (await villageState(B.seat.settlementId)).lastDay + 30;
  await query(`INSERT INTO village_inbox (village_id, day, ref, body) VALUES ($1, $2, $3, $4)`, [
    B.villageId,
    arrival,
    `e2e-protection:${B.villageId}`,
    {
      kind: 'guests-arrive',
      fromVillageId: fromId,
      fromName: 'Lhota',
      guests: [
        {
          ref: { villageId: fromId, personId: guest.id },
          kind: 'protection',
          untilDay: arrival + 365,
          adult: true,
        },
      ],
    },
  ]);

  await attackBridge(a, A, B);

  // správce rozhodl bránit: 6 mužů; výprava hráče B má skupinu 6 mužů s Útokem na skupinu A
  await expect
    .poll(async () => (await decisionOf(A.seat.settlementId, B)) !== null, {
      timeout: 180_000,
      intervals: [1000],
      message: output,
    })
    .toBe(true);
  const decision = (await decisionOf(A.seat.settlementId, B))!;
  expect(decision.defend).toBe(true);
  expect(decision.people).toHaveLength(6);
  const defenders = async (): Promise<{ journeyId: string; men: number } | null> => {
    const s = await journeyOf(B.seat.settlementId);
    const party = s?.parties.find((p) => p.attack?.kind === 'party' && p.defends);
    if (!s || !party) return null;
    const groups = new Set(s.groups.filter((g) => g.party === party.id).map((g) => g.id));
    return { journeyId: s.id, men: s.members.filter((m) => groups.has(m.group)).length };
  };
  await expect
    .poll(async () => (await defenders())?.men ?? 0, { timeout: 180_000, intervals: [1000] })
    .toBe(6);
  const defence = (await defenders())!;
  const target = (await journeyOf(B.seat.settlementId))!.parties.find((p) => p.defends)!.attack!;
  expect(target).toMatchObject({
    kind: 'party',
    journeyId: (await journeyOf(A.seat.settlementId))!.id,
  });

  // obránci sekáče napadnou: jakmile je skupina A v boji výpravy B, worker se zastaví (prohlížeč pak
  // čte boj, který stojí) – ve scéně A je u mostu boj s muži B a skupina B je mezi cizími skupinami
  // na mapě
  await expect
    .poll(
      async () => {
        const s = await journeyOf(A.seat.settlementId);
        const engaged = s?.parties.some((p) => p.engaged?.journeyId === defence.journeyId);
        if (engaged) await pauseWorker(A.seat.settlementId);
        return engaged ?? false;
      },
      { timeout: 240_000, intervals: [250], message: output },
    )
    .toBe(true);
  try {
    await expect
      .poll(
        async () => {
          const fighters = (await journeyScene(a)).fighters ?? [];
          return fighters.some((f) => f.own) && fighters.some((f) => !f.own);
        },
        { timeout: 90_000, intervals: [1000] },
      )
      .toBe(true);
    await expect
      .poll(
        async () =>
          (await visitorsOn(a, B.cell)).find((v) => v.journeyId === defence.journeyId)?.groups
            .length ?? 0,
        { timeout: 60_000, intervals: [1000] },
      )
      .toBeGreaterThan(0);
  } finally {
    worker?.kill('SIGCONT');
  }

  // napadená skupina A vlastní útok ukončila (`engage`) – Útok na most už nemá a sekat nebude; most
  // stojí: v bodu výpravy A nepadl, ve vsi B není přeseknutý a schránka B událost `bridge-cut` nemá
  const last = (await lastJourneyOf(A.seat.settlementId))!;
  expect(last.parties.some((p) => p.attack?.kind === 'bridge')).toBe(false);
  expect((last.bridgeCuts ?? []).some((c) => c.fell === true)).toBe(false);
  expect((await villageStateById(B.villageId)).bridges?.[0]?.gone).toBeUndefined();
  const [cut] = await query<{ n: number }>(
    `SELECT count(*)::int AS n FROM village_inbox
     WHERE village_id = $1 AND body->>'kind' = 'bridge-cut'`,
    [B.villageId],
  );
  expect(cut?.n).toBe(0);

  await ctxs[0]!.close();
});

test('bez posil a bez cesty útěku přes most správce most nebrání: nikoho nepošle, most padne', async ({
  browser,
}) => {
  const ctxs = await Promise.all([browser.newContext(), browser.newContext()]);
  for (const ctx of ctxs) await useUniqueClientIp(ctx);
  const [a, b] = (await Promise.all(ctxs.map((ctx) => ctx.newPage()))) as [Page, Page];
  for (const page of [a, b]) await page.route('**/models/**', (route) => route.abort());
  const A = await villageWithMen(a, 'padaa', 'Bořivoj');
  const B = await riverVillage(b, 'padab');
  await ctxs[1]!.close();
  expect(await valueOf(B, [])).toEqual({ escape: false, reinforcements: false });

  await attackBridge(a, A, B);

  // správce rozhodl nebránit (most bez hodnoty, 6 mužů by na sekáče stačilo)
  await expect
    .poll(async () => (await decisionOf(A.seat.settlementId, B))?.defend ?? null, {
      timeout: 180_000,
      intervals: [1000],
      message: output,
    })
    .toBe(false);

  // muži sekají; zrychlení: práce nad celou do bodu výpravy jen při zastaveném workeru, takt bodu
  // i stavu o jeden dál (krok rozběhnutý před zastavením uložení vzdá) – jako bridge-attack.spec.ts
  await expect
    .poll(async () => ((await journeyOf(A.seat.settlementId))?.bridgeCuts?.[0]?.done ?? 0) > 0, {
      timeout: 180_000,
      intervals: [1000],
    })
    .toBe(true);
  await pauseWorker(A.seat.settlementId);
  try {
    const s = (await journeyOf(A.seat.settlementId))!;
    s.bridgeCuts![0]!.done = 1e6;
    s.tick += 1;
    await query(
      `UPDATE journey_checkpoint SET state = $2, tick = $3 WHERE journey_id = (SELECT j.id
         FROM journey j JOIN settlement st ON st.owner_id = j.player_id
         WHERE st.id = $1 AND j.status = 'active')`,
      [A.seat.settlementId, s, s.tick],
    );
  } finally {
    worker?.kill('SIGCONT');
  }

  // most padl: ves B má událost `bridge-cut` ve schránce, výprava A ho má přeseknutý; obránce mostu
  // hráč B nemá (správce nikoho neposlal – výprava B nese jen ženy na útěku v lese)
  await expect
    .poll(
      async () => {
        const [row] = await query<{ n: number }>(
          `SELECT count(*)::int AS n FROM village_inbox
           WHERE village_id = $1 AND body->>'kind' = 'bridge-cut'`,
          [B.villageId],
        );
        return row?.n ?? 0;
      },
      { timeout: 180_000, intervals: [1000], message: output },
    )
    .toBe(1);
  expect((await journeyOf(A.seat.settlementId))?.bridgeCuts?.[0]?.fell).toBe(true);
  expect(await bridgeDefenders(B.seat.settlementId)).toBe(0);

  await ctxs[0]!.close();
});
