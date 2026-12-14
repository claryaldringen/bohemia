import { spawn, type ChildProcess } from 'node:child_process';
import path from 'node:path';
import { test, expect, type Page } from '@playwright/test';
import {
  fortSegments,
  obstaclesOf,
  outlineOf,
  proposeFortification,
  startFortification,
  villageFortifications,
  type ExpeditionView,
  type JourneyState,
  type Person,
  type Road,
  type SeenCell,
  type VillageState,
  WAR,
} from '@bohemia/game';
import { E2E_ENV } from '../playwright.config';
import { useUniqueClientIp } from './helpers';
import {
  addVillagers,
  journeyScene,
  placedJourney,
  placeReturning,
  screenOf,
  selectPeople,
  sendLord,
  sendSelected,
  villageWithMen,
} from './journey-helpers';
import {
  changeVillageState,
  found,
  newPlayer,
  pollVillage,
  query,
  readyScene,
  villageIdOf,
  villageSpots,
  withBuiltFirstDwelling,
} from './village-helpers';

// Útok skupiny na ves (groups.md – body 1, 2, 10 a 15; plán 2026-12-06-groups – Úloha B4b), hra
// s workerem: skupina vojvody A stojí na mapě vsi B (B před vojskem utíká – správce nemá 1,5× sílu
// nepřítele, groups.md, řádek 53; síla jako u NPC velitele – `stewardDefends`). A přejde
// na cizí mapu (portrét v liště), tlačítko Útok a klik na dům B – Útok na dům je nájezd (groups.md,
// řádek 58), válka prvním útokem. Tlačítka Pobít / Odvést / Nechat nejsou (vzdaný je zajatec –
// groups.md, řádek 39), po boji muži dojdou ke dveřím domu a nic nenaloží ani nezapálí
// (building-capture.md – Útok = probít se dovnitř), Domů a návrat.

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

/** Pohled prohlížeče na výpravu hráče (`/api/journey`): políčko skupiny a co o něm ví. */
async function journeyView(
  page: Page,
): Promise<{ cell: { x: number; y: number }; seen: SeenCell | null } | null> {
  const body = await page.evaluate(async () => {
    const response = await fetch('/api/journey', { cache: 'no-store' });
    return (await response.json()) as { views?: unknown };
  });
  const view = ((body.views ?? []) as ExpeditionView[])[0];
  const cell = view?.parties[0]?.groups[0]?.cell;
  return view && cell ? { cell, seen: view.seen[`${cell.x},${cell.y}`] ?? null } : null;
}

/** Políčko sídla na mapě světa. */
async function cellOf(settlementId: string): Promise<{ x: number; y: number }> {
  const [cell] = await query<{ x: number; y: number }>(
    'SELECT grid_x AS x, grid_y AS y FROM settlement WHERE id = $1',
    [settlementId],
  );
  return cell!;
}

/** Záměry druhu `kind` ve výpravě hráče ze sídla `settlementId` v pořadí (takt a tělo). */
async function intentsOf(
  settlementId: string,
  kind: string,
): Promise<{ tick: number; body: Record<string, unknown> }[]> {
  const rows = await query<{ tick: string; body: Record<string, unknown> }>(
    `SELECT i.tick, i.body FROM journey_intent i
       JOIN journey j ON j.id = i.journey_id
       JOIN settlement s ON s.owner_id = j.player_id
     WHERE s.id = $1 AND i.body->>'kind' = $2
     ORDER BY i.tick, i.seq`,
    [settlementId, kind],
  );
  return rows.map((r) => ({ tick: Number(r.tick), body: r.body }));
}

/**
 * Zastaví worker (SIGSTOP), aby boj nájezdu stál, dokud prohlížeč nevyklikal rozkazy – nájezd trvá
 * jen pár vteřin skutečného času. Ne uprostřed uložení kontrolního bodu výpravy: zámek bodu či
 * řádku výpravy by zdržel záměry hráče (`addIntent` – FOR SHARE) až do SIGCONT; s `villageIds` ani
 * uprostřed zápisu těch vsí (načtení vsi obránce, rozkaz pod zámkem vsi). Dotaz odeslaný těsně
 * před zastavením databáze ještě dokončí (i se zámky) – zkouší se proto až po chvíli.
 */
async function pauseWorker(
  settlementId: string,
  villageIds: readonly string[] = [],
): Promise<void> {
  for (;;) {
    worker?.kill('SIGSTOP');
    await new Promise((resolve) => setTimeout(resolve, 300));
    const free = await query(
      `SELECT 1 FROM journey_checkpoint c
         JOIN journey j ON j.id = c.journey_id
         JOIN settlement s ON s.owner_id = j.player_id
       WHERE s.id = $1 FOR SHARE OF c, j NOWAIT`,
      [settlementId],
    )
      .then(() =>
        query('SELECT 1 FROM village WHERE id = ANY($1::uuid[]) FOR SHARE NOWAIT', [villageIds]),
      )
      .then(
        () => true,
        () => false,
      );
    if (free) return;
    worker?.kill('SIGCONT');
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
}

test('Útok skupiny na cizí ves: boj, muži u dveří domu, návrat', async ({ browser }) => {
  const ctxs = await Promise.all([browser.newContext(), browser.newContext()]);
  for (const ctx of ctxs) await useUniqueClientIp(ctx);
  const [a, b] = (await Promise.all(ctxs.map((ctx) => ctx.newPage()))) as [Page, Page];
  for (const page of [a, b]) await page.route('**/models/**', (route) => route.abort());
  // hráči po sobě – souběžné umístění dvou sídel na mapu světa může zvolit totéž políčko
  const A = await villageWithMen(a, 'najezda', 'Bořivoj');
  const { seat: seatB } = await newPlayer(b, 'najezdb');
  const dwellingB = villageSpots(seatB.landscape).dwelling;
  await found(b, dwellingB, 'Vratislav');
  // ves B (vojvoda a čtyři synové – síla 5) před skupinou A utíká: vojvoda s Ctiborem, Neklanem
  // a dvěma vesničany (síla ≈ 3,8) – 1,5× síla nepřítele je víc, než B má (groups.md, řádek 53)
  await changeVillageState(seatB.settlementId, (st) => withBuiltFirstDwelling(st));
  const villagersA = await addVillagers(A.seat.settlementId, 2);
  // ochrana nového rodu B skončila (war.md – Ochrana nového hráče) – jinak by Útok odmítla
  await query(
    `UPDATE house SET created_at = now() - interval '60 days', placed_at = now() - interval '60 days'
     WHERE ended_at IS NULL AND player_id = (SELECT owner_id FROM settlement WHERE id = $1)`,
    [seatB.settlementId],
  );
  const cellA = await cellOf(A.seat.settlementId);
  const cellB = await cellOf(seatB.settlementId);

  // skupina vojvody A vyrazí; skupina se (zápisem do bodu výjezdu) ocitne na mapě B 40 m od domu B
  // – čeká se, až worker zápis převezme (krok rozběhnutý před zápisem by skupinu vrátil –
  // `placedJourney`)
  await pollVillage(a);
  await selectPeople(a, [A.lordId, ...A.menIds, ...villagersA]);
  await sendSelected(a, { x: A.dwelling.x + 45, z: A.dwelling.z });
  const start = { x: dwellingB.x + 40, z: dwellingB.z };
  const placed = { tick: null as number | null };
  await expect
    .poll(
      async () => {
        if (!(await placedJourney(A.seat.settlementId, cellB, start, placed))) return false;
        const view = await journeyView(a);
        return (
          view !== null &&
          view.cell.x === cellB.x &&
          view.cell.y === cellB.y &&
          (view.seen?.parts.some((p) => p.key.startsWith('dwelling:')) ?? false)
        );
      },
      { timeout: 180_000, intervals: [2000] },
    )
    .toBe(true);

  // klik na portrét v liště přepne scénu na mapu vojvody (vojvoda vybraný)
  const foreign = a.getByTestId('foreign-scene');
  await expect
    .poll(
      async () => {
        if ((await foreign.count()) === 0) await a.getByTestId('lord-away-badge').click();
        return foreign.getAttribute('data-cell', { timeout: 5000 }).catch(() => null);
      },
      { timeout: 90_000, intervals: [3000] },
    )
    .toBe(`${cellB.x},${cellB.y}`);
  await expect(readyScene(a)).toBeVisible({ timeout: 150_000 });
  await a.evaluate(
    ([x, z]) => window.__bohemiaE2E!.moveCameraTo!(x!, z!),
    [dwellingB.x, dwellingB.z],
  );

  // tlačítko Útok a klik na dům B – Útok na dům je napřed nájezd na ves (building-capture.md – Útok =
  // probít se dovnitř, bod 1), po vyhraném boji muži dojdou ke dveřím domu. Kliká se jen, dokud záměr
  // Útoku na dům neodešel: nájezd se otevře, až skupina k domu dojde, a další klik mezitím může trefit
  // jinou věc vsi (vesničana B na útěku). Ves B utekla – nájezd na prázdnou ves skončí za pár taktů
  // a může proběhnout mezi dvěma dotazy, proto stačí jeho záznam v činech skupiny (`errands` – zapíše
  // ho otevření nájezdu)
  const attack = a.getByTestId('expedition-attack');
  await expect(attack).toBeEnabled({ timeout: 60_000 });
  await expect
    .poll(
      async () => {
        const sent = (await intentsOf(A.seat.settlementId, 'attack')).some(
          (i) => (i.body.target as { kind?: string } | undefined)?.kind === 'building',
        );
        const s = await journeyOf(A.seat.settlementId);
        if (sent && (s?.raids?.length || s?.errands?.some((e) => e.kind === 'raid'))) {
          await pauseWorker(A.seat.settlementId);
          return true;
        }
        if (sent) return false;
        if ((await attack.getAttribute('aria-pressed')) !== 'true') await attack.click();
        const at = await screenOf(a, dwellingB.x, dwellingB.z);
        await a.mouse.click(at.x, at.y - 10);
        return false;
      },
      { timeout: 180_000, intervals: [3000] },
    )
    .toBe(true);

  // Pobít / Odvést / Nechat zrušeno (groups.md, řádek 39 – vzdaný je zajatec; Úloha 6 plánu
  // 2026-12-08-captives-forest-herds): tlačítka v panelu nejsou, nájezd běží dál
  await expect(a.getByTestId('expedition-surrender-lead')).toHaveCount(0);
  worker?.kill('SIGCONT');

  // válka prvním útokem
  await expect
    .poll(
      async () => {
        const [row] = await query<{ n: number }>(
          `SELECT count(*)::int AS n FROM war w
             JOIN house h ON h.id IN (w.house_low, w.house_high)
           WHERE w.status = 'active' AND h.player_id =
             (SELECT owner_id FROM settlement WHERE id = $1)`,
          [seatB.settlementId],
        );
        return row?.n ?? 0;
      },
      { timeout: 180_000, intervals: [2000] },
    )
    .toBe(1);

  // po boji muži stojí u dveří domu B a útok skončil – nic se samo nenaloží ani nezapálí
  // (building-capture.md – Útok = probít se dovnitř, bod 4; dřív dům vyplenili a kořist byla
  // v panelu). Zásoby domu teď odveze Obchod skupiny – hlídá house-plunder.spec.ts
  const nearHouse = (s: JourneyState): boolean =>
    s.groups.some(
      (g) =>
        g.cell.x === cellB.x &&
        g.cell.y === cellB.y &&
        Math.hypot(g.pos.x - dwellingB.x, g.pos.z - dwellingB.z) < 12,
    );
  await expect
    .poll(
      async () => {
        const s = await journeyOf(A.seat.settlementId);
        return s !== null && nearHouse(s) && !s.parties.some((p) => p.attack !== undefined);
      },
      { timeout: 300_000, intervals: [2000] },
    )
    .toBe(true);
  const after = (await journeyOf(A.seat.settlementId))!;
  expect(after.burns ?? []).toHaveLength(0);
  expect(after.members.reduce((kg, m) => kg + (m.lootKg ?? 0), 0)).toBe(0);

  // Domů: skupina (zápisem do bodu) na domovské mapě u místa, kam vojvoda vyrazil – scéna se vrátí
  // na ves, po dojetí upozornění o návratu
  await a.getByTestId('expedition-home').click();
  const back = { x: A.dwelling.x + 45, z: A.dwelling.z };
  await expect
    .poll(
      async () => {
        await placeReturning(A.seat.settlementId, cellA, back);
        // upozornění říká, odkud se vrátil a s čím (journey.md – Stav a krok, `journey-returned`)
        return a
          .getByText(/^Bořivoj se vrátil z nájezdu na /)
          .first()
          .isVisible();
      },
      { timeout: 300_000, intervals: [1000] },
    )
    .toBe(true);

  await Promise.all(ctxs.map((ctx) => ctx.close()));
});

// Varování vsi před skupinou (groups.md – body 9 a 14; plán 2026-12-06-groups – Úloha B5): rody A
// a B ve válce, skupina vojvody A stojí na mapě B v dohledu domu B. Vojvoda B doma ji spatří, ves
// ví (`army-warned`), panel dvorce B nabídne volby varování a „Ukrýt v lese“ pošle záměr do
// výpravy A – lidé B odejdou do lesa jako skupina výpravy hráče B (předání – plán
// 2026-12-08-captives-forest-herds, Úloha 12): dojdou ke dveřím hájku a vejdou.
test('Varování před skupinou rodu ve válce: ves B ji spatří a uteče do lesa', async ({
  browser,
}) => {
  const ctxs = await Promise.all([browser.newContext(), browser.newContext()]);
  for (const ctx of ctxs) await useUniqueClientIp(ctx);
  const [a, b] = (await Promise.all(ctxs.map((ctx) => ctx.newPage()))) as [Page, Page];
  for (const page of [a, b]) await page.route('**/models/**', (route) => route.abort());
  const A = await villageWithMen(a, 'varovania', 'Bořivoj');
  const { seat: seatB } = await newPlayer(b, 'varovanib');
  const dwellingB = villageSpots(seatB.landscape).dwelling;
  await found(b, dwellingB, 'Vratislav');
  await changeVillageState(seatB.settlementId, (st) => withBuiltFirstDwelling(st));
  const cellB = await cellOf(seatB.settlementId);

  // skupina A (zápisem do bodu výjezdu) na mapě B 100 m od domu B – v dohledu vsi; čeká se, až
  // worker zápis převezme (krok rozběhnutý před zápisem by skupinu vrátil na mapu A – `placedJourney`)
  await sendLord(a, A, { x: A.dwelling.x + 45, z: A.dwelling.z });
  const start = { x: dwellingB.x + 100, z: dwellingB.z };
  const placed = { tick: null as number | null };
  await expect
    .poll(() => placedJourney(A.seat.settlementId, cellB, start, placed), {
      timeout: 180_000,
      intervals: [2000],
    })
    .toBe(true);

  // válka rodů A a B (zápisem – dnešní střet, jinak by válka bez střetu utichla)
  const houseOf = async (settlementId: string): Promise<string> =>
    (
      await query<{ id: string }>(
        `SELECT id FROM house WHERE ended_at IS NULL
           AND player_id = (SELECT owner_id FROM settlement WHERE id = $1)`,
        [settlementId],
      )
    )[0]!.id;
  const today = (await journeyOf(A.seat.settlementId))!.day;
  await query(
    `INSERT INTO war (house_low, house_high, how, started_at, started_day, last_clash_day)
     VALUES (LEAST($1::uuid, $2::uuid), GREATEST($1::uuid, $2::uuid), 'ambush', now(), $3, $3)`,
    [await houseOf(A.seat.settlementId), await houseOf(seatB.settlementId), today],
  );

  // vojvoda B doma skupinu spatří – varování žije ve výpravě A
  await expect
    .poll(
      async () =>
        (await journeyOf(A.seat.settlementId))?.alarm?.villages.map((v) => v.by).join(',') ?? '',
      { timeout: 180_000, intervals: [2000], message: output },
    )
    .toBe('lord');

  // panel dvorce B: volby varování; Ukrýt v lese
  await expect(readyScene(b)).toBeVisible({ timeout: 150_000 });
  const panel = b.getByTestId('selection-panel');
  await expect
    .poll(
      async () => {
        // kamera B nemusí po načtení mířit na obydlí (dvorec je samostatná stavba)
        await b.evaluate(
          ([x, z]) => window.__bohemiaE2E!.moveCameraTo!(x!, z!),
          [dwellingB.x, dwellingB.z],
        );
        const point = await b.evaluate(
          (p) => window.__bohemiaE2E!.projectToScreen!(p.x, p.z),
          dwellingB,
        );
        if (!point) return null;
        await b.mouse.move(point.x - 3, point.y);
        await b.mouse.click(point.x, point.y);
        return panel.getByTestId('alarm-buttons').count();
      },
      { timeout: 60_000 },
    )
    .toBe(1);
  const forest = panel.getByTestId('alarm-forest');
  await expect
    .poll(
      async () => {
        if (await forest.isEnabled()) return 'ok';
        await forest.hover({ force: true });
        const tip = b.getByTestId('alarm-denied-forest');
        return (await tip.count()) > 0 ? await tip.innerText() : 'zašedlé';
      },
      { timeout: 60_000 },
    )
    .toBe('ok');
  await forest.click();

  // lidé B odešli do lesa – skupina uprchlíků ve výpravě A
  await expect
    .poll(
      async () =>
        (await journeyOf(A.seat.settlementId))?.alarm?.flights.map((f) => f.mode).join(',') ?? '',
      { timeout: 120_000, intervals: [2000], message: output },
    )
    .toBe('forest');
  // … jako jednotky hráče B: jeho výprava je vede do hustého lesa a uvnitř stojí
  await expect
    .poll(
      async () =>
        (await journeyOf(seatB.settlementId))?.groups.some((g) => g.inside?.kind === 'forest') ??
        false,
      { timeout: 180_000, intervals: [2000], message: output },
    )
    .toBe(true);

  await Promise.all(ctxs.map((ctx) => ctx.close()));
});

// Řízení mužů v nájezdu (groups.md, bod 7 – Martin 7. 12. 2026: „Obránce by měl řídit svoje lidi
// v boji stejně jako útočník a stejně jako je tomu v klasických realtimových strategiích, třeba
// v 0AD.“): ves B se brání (vojvoda se syny a Spytihněvem proti samotnému vojvodovi – správce má
// 1,5× sílu, groups.md, řádek 53), skupina vojvody A na ni zaútočí. Za boje (worker stojí)
// A klikne na svého muže v boji na cizí mapě a pravým tlačítkem ho pošle na obránce (Útok na ves
// s vesničanem); B ve scéně své vsi vybere vesničana v boji a pošle ho na útočníka (`defend-raid`).
test('Řízení mužů v nájezdu: útočník i obránce posílají své muže na nepřítele', async ({
  browser,
}) => {
  const ctxs = await Promise.all([browser.newContext(), browser.newContext()]);
  for (const ctx of ctxs) await useUniqueClientIp(ctx);
  const [a, b] = (await Promise.all(ctxs.map((ctx) => ctx.newPage()))) as [Page, Page];
  for (const page of [a, b]) await page.route('**/models/**', (route) => route.abort());
  const A = await villageWithMen(a, 'ridia', 'Bořivoj');
  const { seat: seatB } = await newPlayer(b, 'ridib');
  const dwellingB = villageSpots(seatB.landscape).dwelling;
  await found(b, dwellingB, 'Vratislav');
  await changeVillageState(seatB.settlementId, (st) => {
    const lord = st.people.find((p) => p.id === st.dynasty?.lordId)!;
    const id = Math.max(...st.people.map((p) => p.id)) + 1;
    const man: Person = {
      id,
      bornDay: st.lastDay - 22 * 366,
      dwellingId: lord.dwellingId,
      sex: 'male',
      line: true,
      name: 'Spytihněv',
    };
    return withBuiltFirstDwelling({ ...st, people: [...st.people, man] });
  });
  await query(
    `UPDATE house SET created_at = now() - interval '60 days', placed_at = now() - interval '60 days'
     WHERE ended_at IS NULL AND player_id = (SELECT owner_id FROM settlement WHERE id = $1)`,
    [seatB.settlementId],
  );
  const cellB = await cellOf(seatB.settlementId);
  await sendLord(a, A, { x: A.dwelling.x + 45, z: A.dwelling.z });
  const placed = { tick: null as number | null };
  const start = { x: dwellingB.x + 40, z: dwellingB.z };
  await expect
    .poll(
      async () => {
        if (!(await placedJourney(A.seat.settlementId, cellB, start, placed))) return false;
        const view = await journeyView(a);
        return view !== null && view.cell.x === cellB.x && view.cell.y === cellB.y;
      },
      { timeout: 180_000, intervals: [2000] },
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
    .toBe(`${cellB.x},${cellB.y}`);
  await expect(readyScene(a)).toBeVisible({ timeout: 150_000 });
  await a.evaluate(
    ([x, z]) => window.__bohemiaE2E!.moveCameraTo!(x!, z!),
    [dwellingB.x, dwellingB.z],
  );

  // Útok a klik na dům B; jakmile je boj nájezdu v bodu výpravy (obránci stojí), worker stojí
  const raidVillages = [
    await villageIdOf(A.seat.settlementId),
    await villageIdOf(seatB.settlementId),
  ];
  const attack = a.getByTestId('expedition-attack');
  await expect(attack).toBeEnabled({ timeout: 60_000 });
  await expect
    .poll(
      async () => {
        const s = await journeyOf(A.seat.settlementId);
        const battle = s?.raids?.[0]?.battle;
        if (battle?.outcome === 'ongoing' && battle.fighters.some((f) => f.side === 'defend')) {
          await pauseWorker(A.seat.settlementId, raidVillages);
          return true;
        }
        // klik na dům zadá útok na stavbu (`building`) – rozkaz se vydá jednou; opakovaný klik
        // by ho každou sekundu vydal znovu a pod zátěží by nájezd nezačal
        if (!s?.parties.some((p) => p.attack !== undefined) && !s?.raids?.length) {
          if ((await attack.getAttribute('aria-pressed')) !== 'true') await attack.click();
          const at = await screenOf(a, dwellingB.x, dwellingB.z);
          await a.mouse.click(at.x, at.y - 10);
        }
        return false;
      },
      { timeout: 180_000, intervals: [1000] },
    )
    .toBe(true);

  // útočník: klik na svého muže v boji (kroužek), pravé tlačítko na obránce
  const sendOn = async (page: Page): Promise<string> => {
    const fighters = (await journeyScene(page)).fighters ?? [];
    const mine = fighters.find((f) => f.own);
    const foe = fighters.find((f) => !f.own);
    if (!mine || !foe) return 'no-fight';
    const at = await screenOf(page, mine.x, mine.z);
    await page.mouse.click(at.x, at.y - 10);
    const chosen = ((await journeyScene(page)).fighters ?? []).filter((f) => f.selected);
    if (chosen.length !== 1 || !chosen[0]!.own) return 'not-selected';
    const to = await screenOf(page, foe.x, foe.z);
    await page.mouse.click(to.x, to.y - 10, { button: 'right' });
    return 'sent';
  };
  const intents = async (kind: string): Promise<unknown[]> =>
    (await intentsOf(A.seat.settlementId, kind)).map((i) => i.body);
  await expect.poll(() => sendOn(a), { timeout: 120_000, intervals: [500] }).toBe('sent');
  await expect
    .poll(
      async () =>
        (await intents('attack')).some(
          (x) =>
            (x as { target?: { kind?: string; personId?: number } }).target?.personId !== undefined,
        ),
      { timeout: 30_000 },
    )
    .toBe(true);

  // obránce: scéna své vsi s bojem nájezdu (dotaz při načtení), klik na vesničana, pravé tlačítko
  // na útočníka – záměr `defend-raid` s Útokem do výpravy A
  await b.reload();
  await expect(readyScene(b)).toBeVisible({ timeout: 150_000 });
  await b.evaluate(
    ([x, z]) => window.__bohemiaE2E!.moveCameraTo!(x!, z!),
    [dwellingB.x, dwellingB.z],
  );
  await expect.poll(() => sendOn(b), { timeout: 120_000, intervals: [500] }).toBe('sent');
  await expect
    .poll(
      async () =>
        (await intents('defend-raid')).map(
          (x) => (x as { order?: { kind?: string } }).order?.kind ?? null,
        ),
      { timeout: 30_000 },
    )
    .toContain('attack');
  await b.screenshot({ path: test.info().outputPath('raid-defender.png'), scale: 'css' });
  worker?.kill('SIGCONT');
  await Promise.all(ctxs.map((ctx) => ctx.close()));
});

/** Leží bod uvnitř mnohoúhelníku (paprsek ve směru +x)? */
function insidePolygon(p: { x: number; z: number }, poly: readonly (readonly number[])[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i] as [number, number];
    const [xj, zj] = poly[j] as [number, number];
    if (zi > p.z !== zj > p.z && p.x < ((xj - xi) * (p.z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

// Nájezd skupiny na ves s palisádou s ochozem (plán 2026-12-06-groups – Úloha B12; dřív to ověřovalo
// tažení, plán hradeb – Úloha 22): ves B (vojvoda a Spytihněv) má kolem dvorce hotovou palisádu
// s ochozem bez bran, vojvoda A klikne na úsek hradby (Útok na úsek – hloučky jdou hradbu prolomit,
// ne přelézt). Obránci dostanou stanoviště na hradbě; prolomení palisády jedním mužem trvá v pomalém
// světě testů hodiny, proto se (worker stojí) dopíše jen zbývající práce průlomu; boj jinak běží
// v reálném čase a končí splněným cílem hloučku.
test('Nájezd skupiny na ves s palisádou s ochozem: obránci na hradbě, průlom úseku, konec boje', async ({
  browser,
}) => {
  const ctxs = await Promise.all([browser.newContext(), browser.newContext()]);
  for (const ctx of ctxs) await useUniqueClientIp(ctx);
  const [a, b] = (await Promise.all(ctxs.map((ctx) => ctx.newPage()))) as [Page, Page];
  for (const page of [a, b]) await page.route('**/models/**', (route) => route.abort());
  const A = await villageWithMen(a, 'palisa', 'Bořivoj');
  // vojvoda A bez šípů – střelec úsek neprolamuje, jen ostřeluje lidi na hradbě (battle-objective.ts);
  // dřív prolamoval jen díky šiku boje, který ho postavil za palisádu
  await changeVillageState(A.seat.settlementId, (st) => ({
    ...st,
    people: st.people.map((p) => (p.id === A.lordId ? { ...p, quiver: 0 } : p)),
  }));
  await pollVillage(a);
  const { seat: seatB } = await newPlayer(b, 'palisb');
  const dwellingB = villageSpots(seatB.landscape).dwelling;
  await found(b, dwellingB, 'Vratislav');
  // ves B: vojvoda, Spytihněv, dostavěná zemnice a kolem dvorce hotová palisáda s ochozem bez bran
  const stateB = await changeVillageState(seatB.settlementId, (st) => {
    const lord = st.people.find((p) => p.id === st.dynasty?.lordId)!;
    const id = Math.max(...st.people.map((p) => p.id)) + 1;
    const man: Person = {
      id,
      bornDay: st.lastDay - 22 * 366,
      dwellingId: lord.dwellingId,
      sex: 'male',
      line: true,
      name: 'Spytihněv',
    };
    const built = withBuiltFirstDwelling({ ...st, people: [...st.people, man] });
    const d = built.dwellings[0]!;
    const sq = d.plot?.square;
    const home = sq ? { x: sq.x, z: sq.z } : { x: d.position.x, z: d.position.z };
    const obstacles = obstaclesOf(seatB.landscape);
    const proposal = proposeFortification(
      built,
      built.lastDay,
      seatB.landscape,
      obstacles,
      'palisade',
      home,
    );
    expect(proposal.check.reason).toBeNull();
    const started = startFortification(built, built.lastDay, seatB.landscape, obstacles, {
      points: proposal.points,
      kind: 'palisade',
    });
    if (!started.ok) throw new Error(started.reason);
    const fortified = started.state;
    fortified.constructions = fortified.constructions.filter((c) => c.kind !== 'fortification');
    const fort = villageFortifications(fortified)[0]!;
    fort.kind = 'walkway';
    fort.gates = [];
    for (const seg of fort.segments) {
      seg.builtDay = fortified.lastDay;
      seg.state = 1;
    }
    return fortified;
  });
  const fortB = villageFortifications(stateB)[0]!;
  const ring = fortSegments(outlineOf(seatB.landscape, fortB)!).map((s) => s.mid);
  await query(
    `UPDATE house SET created_at = now() - interval '60 days', placed_at = now() - interval '60 days'
     WHERE ended_at IS NULL AND player_id = (SELECT owner_id FROM settlement WHERE id = $1)`,
    [seatB.settlementId],
  );
  const cellB = await cellOf(seatB.settlementId);
  await sendLord(a, A, { x: A.dwelling.x + 45, z: A.dwelling.z });
  const placed = { tick: null as number | null };
  // klik na úsek hradby nejblíž vojvodovi (Útok na úsek – groups.md, Útok na dřevěné stavby)
  const wallSpot = ring.reduce((best, m) => (m[0] > best[0] ? m : best), ring[0]!);
  // vojvoda A stojí 30 m vně hradby
  const start = { x: Math.max(...ring.map((p) => p[0])) + 30, z: dwellingB.z };
  expect(insidePolygon(start, ring)).toBe(false);
  await expect
    .poll(
      async () => {
        if (!(await placedJourney(A.seat.settlementId, cellB, start, placed))) return false;
        const view = await journeyView(a);
        return view !== null && view.cell.x === cellB.x && view.cell.y === cellB.y;
      },
      { timeout: 180_000, intervals: [2000] },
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
    .toBe(`${cellB.x},${cellB.y}`);
  await expect(readyScene(a)).toBeVisible({ timeout: 150_000 });
  await a.evaluate(
    ([x, z]) => window.__bohemiaE2E!.moveCameraTo!(x!, z!),
    [dwellingB.x, dwellingB.z],
  );

  // Útok a klik na dům B – útok se zadá jednou (opakovaný klik by rozkaz vydával znovu)
  const attack = a.getByTestId('expedition-attack');
  await expect(attack).toBeEnabled({ timeout: 60_000 });
  await expect
    .poll(
      async () => {
        const s = await journeyOf(A.seat.settlementId);
        const battle = s?.raids?.[0]?.battle;
        if (battle && battle.fighters.some((f) => f.side === 'defend')) return true;
        if (!s?.parties.some((p) => p.attack !== undefined) && !s?.raids?.length) {
          if ((await attack.getAttribute('aria-pressed')) !== 'true') await attack.click();
          const at = await screenOf(a, wallSpot[0], wallSpot[1]);
          await a.mouse.click(at.x, at.y - 4);
        }
        return false;
      },
      { timeout: 180_000, intervals: [1000] },
    )
    .toBe(true);
  // boj sleduje bod výpravy: obránci na hradbě (stanoviště do 10 m od úseku), útočníci rozdělávají
  // průlom (zbývající práce se dopíše – worker stojí, bod se přepíše jen když se nezměnil), konec
  const near = (p: { x: number; z: number }): boolean =>
    ring.some((m) => (m[0] - p.x) ** 2 + (m[1] - p.z) ** 2 < 10 * 10);
  const seen = { onWall: false, breaching: false };
  const shorten = async (): Promise<void> => {
    const raidVillages = [
      await villageIdOf(A.seat.settlementId),
      await villageIdOf(seatB.settlementId),
    ];
    await pauseWorker(A.seat.settlementId, raidVillages);
    try {
      const [row] = await query<{ id: string; tick: string; state: JourneyState }>(
        `SELECT j.id, c.tick, c.state FROM journey j
           JOIN journey_checkpoint c ON c.journey_id = j.id
           JOIN settlement s ON s.owner_id = j.player_id
         WHERE s.id = $1 AND j.status = 'active'`,
        [A.seat.settlementId],
      );
      let changed = false;
      for (const br of row?.state.raids?.[0]?.battle?.breaches ?? []) {
        if (!br.progress.breached && br.progress.done < br.progress.required - 1) {
          br.progress.done = br.progress.required - 1;
          changed = true;
        }
      }
      if (row && changed) {
        await query(
          'UPDATE journey_checkpoint SET state = $3::jsonb WHERE journey_id = $1 AND tick = $2',
          [row.id, row.tick, JSON.stringify(row.state)],
        );
      }
    } finally {
      worker?.kill('SIGCONT');
    }
  };
  await expect
    .poll(
      async () => {
        const s = await journeyOf(A.seat.settlementId);
        const battle = s?.raids?.[0]?.battle;
        // boj skončil (nájezd zmizel z bodu výpravy po splněném cíli hloučku)
        if (!battle) return seen.onWall && seen.breaching;
        if (battle.fighters.some((f) => f.side === 'defend' && f.post && near(f.post))) {
          seen.onWall = true;
        }
        if (
          battle.breaches.some(
            (br) => !br.progress.breached && br.progress.done < br.progress.required - 1,
          )
        ) {
          seen.breaching = true;
          await shorten();
        }
        return battle.outcome !== 'ongoing';
      },
      { timeout: 300_000, intervals: [500] },
    )
    .toBe(true);
  expect(seen.onWall).toBe(true);
  expect(seen.breaching).toBe(true);
  await Promise.all(ctxs.map((ctx) => ctx.close()));
});

test('Útok na dům za palisádou s ochozem: útočník jde přes hradbu (žebřík nebo prolomení)', async ({
  browser,
}) => {
  const ctxs = await Promise.all([browser.newContext(), browser.newContext()]);
  for (const ctx of ctxs) await useUniqueClientIp(ctx);
  const [a, b] = (await Promise.all(ctxs.map((ctx) => ctx.newPage()))) as [Page, Page];
  for (const page of [a, b]) await page.route('**/models/**', (route) => route.abort());
  const A = await villageWithMen(a, 'palhua', 'Bořivoj');
  // vojvoda A s lukem a jediným šípem: Útok na dům za hradbou bez průchodu chce střelce (jinak důvod
  // „Dům je za hradbou a nikdo nemá luk.“) – šípem dům zapálí a dál bojuje zblízka, tedy přes hradbu
  await changeVillageState(A.seat.settlementId, (st) => ({
    ...st,
    people: st.people.map((p) => (p.id === A.lordId ? { ...p, quiver: 1 } : p)),
  }));
  await pollVillage(a);
  const { seat: seatB } = await newPlayer(b, 'palhub');
  const dwellingB = villageSpots(seatB.landscape).dwelling;
  await found(b, dwellingB, 'Vratislav');
  // ves B: vojvoda, Spytihněv, dostavěná zemnice a kolem dvorce hotová palisáda s ochozem bez bran
  const stateB = await changeVillageState(seatB.settlementId, (st) => {
    const lord = st.people.find((p) => p.id === st.dynasty?.lordId)!;
    const id = Math.max(...st.people.map((p) => p.id)) + 1;
    const man: Person = {
      id,
      bornDay: st.lastDay - 22 * 366,
      dwellingId: lord.dwellingId,
      sex: 'male',
      line: true,
      name: 'Spytihněv',
    };
    const built = withBuiltFirstDwelling({ ...st, people: [...st.people, man] });
    const d = built.dwellings[0]!;
    const sq = d.plot?.square;
    const home = sq ? { x: sq.x, z: sq.z } : { x: d.position.x, z: d.position.z };
    const obstacles = obstaclesOf(seatB.landscape);
    const proposal = proposeFortification(
      built,
      built.lastDay,
      seatB.landscape,
      obstacles,
      'palisade',
      home,
    );
    expect(proposal.check.reason).toBeNull();
    const started = startFortification(built, built.lastDay, seatB.landscape, obstacles, {
      points: proposal.points,
      kind: 'palisade',
    });
    if (!started.ok) throw new Error(started.reason);
    const fortified = started.state;
    fortified.constructions = fortified.constructions.filter((c) => c.kind !== 'fortification');
    const fort = villageFortifications(fortified)[0]!;
    fort.kind = 'walkway';
    fort.gates = [];
    for (const seg of fort.segments) {
      seg.builtDay = fortified.lastDay;
      seg.state = 1;
    }
    return fortified;
  });
  const fortB = villageFortifications(stateB)[0]!;
  const ring = fortSegments(outlineOf(seatB.landscape, fortB)!).map((s) => s.mid);
  await query(
    `UPDATE house SET created_at = now() - interval '60 days', placed_at = now() - interval '60 days'
     WHERE ended_at IS NULL AND player_id = (SELECT owner_id FROM settlement WHERE id = $1)`,
    [seatB.settlementId],
  );
  const cellB = await cellOf(seatB.settlementId);
  await sendLord(a, A, { x: A.dwelling.x + 45, z: A.dwelling.z });
  const placed = { tick: null as number | null };
  // vojvoda A stojí 30 m vně hradby
  const start = { x: Math.max(...ring.map((p) => p[0])) + 30, z: dwellingB.z };
  expect(insidePolygon(start, ring)).toBe(false);
  await expect
    .poll(
      async () => {
        if (!(await placedJourney(A.seat.settlementId, cellB, start, placed))) return false;
        const view = await journeyView(a);
        return view !== null && view.cell.x === cellB.x && view.cell.y === cellB.y;
      },
      { timeout: 180_000, intervals: [2000] },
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
    .toBe(`${cellB.x},${cellB.y}`);
  await expect(readyScene(a)).toBeVisible({ timeout: 150_000 });
  await a.evaluate(
    ([x, z]) => window.__bohemiaE2E!.moveCameraTo!(x!, z!),
    [dwellingB.x, dwellingB.z],
  );

  // Útok a klik na dům B (za palisádou) – útok se zadá jednou (opakovaný klik by rozkaz vydával znovu)
  const attack = a.getByTestId('expedition-attack');
  await expect(attack).toBeEnabled({ timeout: 60_000 });
  await expect
    .poll(
      async () => {
        const s = await journeyOf(A.seat.settlementId);
        // nájezd na ves domu běží a cílem skupiny zůstává dům
        if (s?.raids?.length) return s.parties.some((p) => p.attack?.kind === 'building');
        if (!s?.parties.some((p) => p.attack !== undefined)) {
          if ((await attack.getAttribute('aria-pressed')) !== 'true') await attack.click();
          const at = await screenOf(a, dwellingB.x, dwellingB.z);
          // dům za hradbou bez průchodu: Útok bez Ctrl se odmítne (ke dveřím se nedá dojít –
          // building-capture.md, Útok), s Ctrl ho zapálí střelec a bojuje se přes hradbu
          await a.keyboard.down('Control');
          await a.mouse.click(at.x, at.y - 4);
          await a.keyboard.up('Control');
        }
        return false;
      },
      { timeout: 180_000, intervals: [1000] },
    )
    .toBe(true);
  // boj sleduje bod výpravy: dům chytne zápalným šípem ještě v boji, vojvoda A nestojí za hradbou
  // (dřív ho šik boje postavil za palisádu) a bez šípů jde přes hradbu – pro žebřík do
  // lesa (`climb`) nebo prolamuje (`breach`); výroba žebříku a práce průlomu se zkrátí (worker stojí,
  // bod se přepíše jen když se změnil) a útočník musí žebřík donést či průlom dokončit
  const seen = { lit: false, slipped: false, crossing: false, past: false };
  const shorten = async (): Promise<void> => {
    const raidVillages = [
      await villageIdOf(A.seat.settlementId),
      await villageIdOf(seatB.settlementId),
    ];
    await pauseWorker(A.seat.settlementId, raidVillages);
    try {
      const [row] = await query<{ id: string; tick: string; state: JourneyState }>(
        `SELECT j.id, c.tick, c.state FROM journey j
           JOIN journey_checkpoint c ON c.journey_id = j.id
           JOIN settlement s ON s.owner_id = j.player_id
         WHERE s.id = $1 AND j.status = 'active'`,
        [A.seat.settlementId],
      );
      const battle = row?.state.raids?.[0]?.battle;
      let changed = false;
      for (const f of battle?.fighters ?? []) {
        if (f.side === 'attack' && f.climb?.phase === 'make' && f.climb.ticks > 1) {
          f.climb.ticks = 1;
          changed = true;
        }
      }
      for (const br of battle?.breaches ?? []) {
        if (!br.progress.breached && br.progress.done < br.progress.required - 1) {
          br.progress.done = br.progress.required - 1;
          changed = true;
        }
      }
      if (row && changed) {
        await query(
          'UPDATE journey_checkpoint SET state = $3::jsonb WHERE journey_id = $1 AND tick = $2',
          [row.id, row.tick, JSON.stringify(row.state)],
        );
      }
    } finally {
      worker?.kill('SIGCONT');
    }
  };
  await expect
    .poll(
      async () => {
        const s = await journeyOf(A.seat.settlementId);
        if (s?.burns?.length) seen.lit = true;
        const battle = s?.raids?.[0]?.battle;
        if (!battle) return seen.past;
        const lord = battle.fighters.find((f) => f.side === 'attack');
        if (!lord) return false;
        const breached = battle.breaches.some((br) => br.progress.breached);
        if (!seen.past && !breached && !lord.climb && insidePolygon(lord.pos, ring)) {
          seen.slipped = true;
        }
        if (lord.state === 'climb' || lord.state === 'breach') seen.crossing = true;
        if (lord.climb && lord.climb.phase !== 'make') seen.past = true;
        if (breached) seen.past = true;
        if (seen.past) return true;
        if (lord.climb?.phase === 'make' && lord.climb.ticks > 1) await shorten();
        else if (battle.breaches.some((br) => br.progress.done < br.progress.required - 1)) {
          await shorten();
        }
        return false;
      },
      { timeout: 300_000, intervals: [500] },
    )
    .toBe(true);
  // dům chytne: zápalným šípem, až střelec stojí v dostřelu (vojvoda, který šel pro žebřík do
  // lesa, se k hradbě vrátí až s ním), nebo – prolomil-li hradbu dřív, dům už za ní zavřený není
  // a šíp nepotřebuje (`shutInFort`) – rukou zevnitř
  await expect
    .poll(
      async () => {
        if (!seen.lit) {
          const s = await journeyOf(A.seat.settlementId);
          if (s?.burns?.length) seen.lit = true;
        }
        return seen.lit;
      },
      { timeout: 180_000, intervals: [1000] },
    )
    .toBe(true);
  expect(seen.slipped).toBe(false);
  expect(seen.crossing).toBe(true);
  await Promise.all(ctxs.map((ctx) => ctx.close()));
});

// Brány zavírá správce (fortifications.md – Kdo zavírá bránu, Martin 12. 12. 2026: „Bránu zavírá hráč
// nebo správce ve chvíli, kdy usoudí, že příchozí mají nepřátelské úmysly“; plán
// 2026-12-12-gate-control – Úloha 7): ves B má kolem dvorce hotovou palisádu s branami na cestě,
// vojvoda B je pryč (`away` – za ves rozhoduje správce hned). Vojvoda A stojí 30 m od východní
// brány, rody jsou ve válce – správce při varování brány zavře: záznam ve varování výpravy A,
// událost vsi (stav vsi ji použije až další herní den – v pomalém světě testů za hodiny) a do té
// doby překryv – scéna B kreslí brány zavřené hned. Útok na dům B začne boj se zavřenými branami
// a vojvoda A jde přes hradbu (žebřík nebo prolomení), ne otevřenou branou. Po odchodu A z mapy
// správce brány otevře (událost vsi na den po odchodu) a scéna B je kreslí otevřené.
test('Správce zavře brány při varování: boj začne se zavřenými, po odchodu nepřítele je otevře', async ({
  browser,
}) => {
  const ctxs = await Promise.all([browser.newContext(), browser.newContext()]);
  for (const ctx of ctxs) await useUniqueClientIp(ctx);
  const [a, b] = (await Promise.all(ctxs.map((ctx) => ctx.newPage()))) as [Page, Page];
  for (const page of [a, b]) await page.route('**/models/**', (route) => route.abort());
  const A = await villageWithMen(a, 'branya', 'Bořivoj');
  // vojvoda A s lukem a jediným šípem – dům za zavřenou hradbou chce střelce (jinak důvod „Dům je za
  // hradbou a nikdo nemá luk.“)
  await changeVillageState(A.seat.settlementId, (st) => ({
    ...st,
    people: st.people.map((p) => (p.id === A.lordId ? { ...p, quiver: 1 } : p)),
  }));
  await pollVillage(a);
  const { seat: seatB } = await newPlayer(b, 'branyb');
  const dwellingB = villageSpots(seatB.landscape).dwelling;
  await found(b, dwellingB, 'Vratislav');
  // ves B: dostavěná zemnice, vojvoda pryč, pevná cesta přes dvorec (západ – východ) a kolem hotová
  // palisáda z návrhu – brány samy na obou průsečících cesty
  const stateB = await changeVillageState(seatB.settlementId, (st) => {
    const lordId = st.dynasty!.lordId!;
    const built = withBuiltFirstDwelling({
      ...st,
      woodLogs: 600,
      people: st.people.map((p) =>
        p.id === lordId
          ? { ...p, away: { kind: 'craft' as const, untilDay: st.lastDay + 365 } }
          : p,
      ),
    });
    const d = built.dwellings[0]!;
    const sq = d.plot?.square;
    const home = sq ? { x: sq.x, z: sq.z } : { x: d.position.x, z: d.position.z };
    const road: Road = {
      id: built.nextId++,
      points: [
        { x: home.x - 60, z: home.z },
        { x: home.x + 60, z: home.z },
      ],
      bornDay: built.lastDay,
      grade: 'improved',
      traffic: [],
      spots: [],
    };
    built.roads = { ...(built.roads ?? { roads: [] }), roads: [road] } as VillageState['roads'];
    const obstacles = obstaclesOf(seatB.landscape);
    const proposal = proposeFortification(
      built,
      built.lastDay,
      seatB.landscape,
      obstacles,
      'palisade',
      home,
    );
    expect(proposal.check.reason).toBeNull();
    const started = startFortification(built, built.lastDay, seatB.landscape, obstacles, {
      points: proposal.points,
      kind: 'palisade',
    });
    if (!started.ok) throw new Error(started.reason);
    const fortified = started.state;
    fortified.constructions = fortified.constructions.filter((c) => c.kind !== 'fortification');
    for (const seg of villageFortifications(fortified)[0]!.segments) {
      seg.builtDay = fortified.lastDay;
      seg.state = 1;
    }
    return fortified;
  });
  const fortB = villageFortifications(stateB)[0]!;
  expect(fortB.gates).toHaveLength(2);
  const gateSegments = fortB.gates.map((g) => g.segment).sort((x, y) => x - y);
  const ring = fortSegments(outlineOf(seatB.landscape, fortB)!).map((s) => s.mid);
  const villageB = await villageIdOf(seatB.settlementId);
  await query(
    `UPDATE house SET created_at = now() - interval '60 days', placed_at = now() - interval '60 days'
     WHERE ended_at IS NULL AND player_id = (SELECT owner_id FROM settlement WHERE id = $1)`,
    [seatB.settlementId],
  );
  /** Úseky zavřených bran opevnění B ve scéně vsi B (háček rendereru opevnění). */
  const sceneClosed = (): Promise<number[]> =>
    b.evaluate(
      (id) =>
        [...(window.__bohemiaE2E!.fortGates?.().find((f) => f.id === id)?.closedGates ?? [])].sort(
          (x, y) => x - y,
        ),
      fortB.id,
    );
  /** Události `steward-gates` ve schránce vsi B v pořadí zápisu (zavřít / otevřít). */
  const gateEvents = async (): Promise<boolean[]> =>
    (
      await query<{ closed: boolean }>(
        `SELECT (body->>'closed')::boolean AS closed FROM village_inbox
         WHERE village_id = $1 AND body->>'kind' = 'steward-gates' ORDER BY seq`,
        [villageB],
      )
    ).map((r) => r.closed);
  await expect(readyScene(b)).toBeVisible({ timeout: 150_000 });
  await expect.poll(sceneClosed, { timeout: 60_000 }).toEqual([]);

  // vojvoda A 30 m vně hradby u východní brány (cesta)
  const cellB = await cellOf(seatB.settlementId);
  await sendLord(a, A, { x: A.dwelling.x + 45, z: A.dwelling.z });
  const start = { x: Math.max(...ring.map((p) => p[0])) + 30, z: dwellingB.z };
  expect(insidePolygon(start, ring)).toBe(false);
  const placed = { tick: null as number | null };
  await expect
    .poll(() => placedJourney(A.seat.settlementId, cellB, start, placed), {
      timeout: 180_000,
      intervals: [2000],
    })
    .toBe(true);

  // válka rodů A a B (zápisem – dnešní střet)
  const houseOf = async (settlementId: string): Promise<string> =>
    (
      await query<{ id: string }>(
        `SELECT id FROM house WHERE ended_at IS NULL
           AND player_id = (SELECT owner_id FROM settlement WHERE id = $1)`,
        [settlementId],
      )
    )[0]!.id;
  const today = (await journeyOf(A.seat.settlementId))!.day;
  await query(
    `INSERT INTO war (house_low, house_high, how, started_at, started_day, last_clash_day)
     VALUES (LEAST($1::uuid, $2::uuid), GREATEST($1::uuid, $2::uuid), 'ambush', now(), $3, $3)`,
    [await houseOf(A.seat.settlementId), await houseOf(seatB.settlementId), today],
  );

  // správce B při varování brány zavřel: záznam ve varování výpravy A a událost vsi B
  await expect
    .poll(
      async () => {
        const v = (await journeyOf(A.seat.settlementId))?.alarm?.villages.find(
          (x) => x.villageId === villageB,
        );
        return v ? `${v.decided ?? '-'}:${v.gates ? 'gates' : '-'}` : null;
      },
      { timeout: 180_000, intervals: [2000], message: output },
    )
    .toBe('steward:gates');
  expect(await gateEvents()).toEqual([true]);
  // scéna B kreslí obě brány zavřené hned (překryv – stav vsi zatím událost nepoužil)
  await expect.poll(sceneClosed, { timeout: 120_000, intervals: [2000] }).toEqual(gateSegments);

  // A přejde na mapu B, Útok a klik na dům B
  const foreign = a.getByTestId('foreign-scene');
  await expect
    .poll(
      async () => {
        if ((await foreign.count()) === 0) await a.getByTestId('lord-away-badge').click();
        return foreign.getAttribute('data-cell', { timeout: 5000 }).catch(() => null);
      },
      { timeout: 90_000, intervals: [3000] },
    )
    .toBe(`${cellB.x},${cellB.y}`);
  await expect(readyScene(a)).toBeVisible({ timeout: 150_000 });
  await a.evaluate(
    ([x, z]) => window.__bohemiaE2E!.moveCameraTo!(x!, z!),
    [dwellingB.x, dwellingB.z],
  );
  const attack = a.getByTestId('expedition-attack');
  await expect(attack).toBeEnabled({ timeout: 60_000 });
  await expect
    .poll(
      async () => {
        const s = await journeyOf(A.seat.settlementId);
        if (s?.raids?.length) return true;
        if (!s?.parties.some((p) => p.attack !== undefined)) {
          if ((await attack.getAttribute('aria-pressed')) !== 'true') await attack.click();
          const at = await screenOf(a, dwellingB.x, dwellingB.z);
          await a.mouse.click(at.x, at.y - 4);
        }
        return false;
      },
      { timeout: 180_000, intervals: [1000] },
    )
    .toBe(true);

  // boj začne se zavřenými branami (brány nezavírá boj sám – jak je nechal správce) a vojvoda A se
  // dovnitř nedostane jinak než přes hradbu: žebřík, nebo průlom (brány či zdi)
  const seen = { gates: null as number[] | null, slipped: false, crossing: false };
  await expect
    .poll(
      async () => {
        const battle = (await journeyOf(A.seat.settlementId))?.raids?.[0]?.battle;
        if (!battle) return seen.crossing;
        // klíč brány boje `pořadí opevnění:úsek` – ves B má jedno opevnění
        seen.gates ??= battle.closedGates.map((k) => Number(k.split(':')[1])).sort((x, y) => x - y);
        const lord = battle.fighters.find((f) => f.side === 'attack');
        if (!lord) return seen.crossing;
        const breached = battle.breaches.some((br) => br.progress.breached);
        if (!breached && !lord.climb && insidePolygon(lord.pos, ring)) seen.slipped = true;
        if (lord.climb || lord.state === 'climb' || lord.state === 'breach') seen.crossing = true;
        if (battle.breaches.length > 0) seen.crossing = true;
        return seen.crossing;
      },
      { timeout: 300_000, intervals: [500], message: output },
    )
    .toBe(true);
  expect(seen.gates).toEqual(gateSegments);
  expect(seen.slipped).toBe(false);

  // A odejde (Domů; skupinu na domovskou mapu A postaví zápis – cestu přes mapy nahradí): správce
  // brány otevře – událost vsi B na den po odchodu, scéna B je kreslí otevřené
  const cellA = await cellOf(A.seat.settlementId);
  const home = a.getByTestId('expedition-home');
  await expect
    .poll(
      async () => {
        const s = await journeyOf(A.seat.settlementId);
        if (!s) return true;
        if (s.parties[0]?.phase !== 'returning') {
          if (await home.isVisible()) await home.click();
          return false;
        }
        // zápis bodu přepíše worker, který ho uloží ze stejného taktu (`saveCheckpoint` hlídá jen
        // takt) – skupina by šla domů přes mapu B hodiny; hotovo, až další čtení najde skupinu na A
        const group = s.groups[0];
        if (group?.cell.x === cellA.x && group.cell.y === cellA.y) return true;
        await placeReturning(A.seat.settlementId, cellA, { x: A.dwelling.x + 45, z: A.dwelling.z });
        return false;
      },
      { timeout: 180_000, intervals: [2000], message: output },
    )
    .toBe(true);
  // den po odchodu nepřítele (`returnDayAfter`) je v pomalém světě testů za hodiny: skončila-li
  // výprava, otevření dopíše její konec (`stewardGatesEnd`); běží-li dál mimo mapu B, zápis posune
  // den hrozby o den zpět (`threatDay`) – jako by den uběhl (zapíše jen do nezměněného bodu)
  await expect
    .poll(
      async () => {
        const events = await gateEvents();
        if (events.length >= 2) return events;
        const [row] = await query<{ id: string; tick: string; state: JourneyState }>(
          `SELECT j.id, c.tick, c.state FROM journey j
             JOIN journey_checkpoint c ON c.journey_id = j.id
             JOIN settlement s ON s.owner_id = j.player_id
           WHERE s.id = $1 AND j.status = 'active'`,
          [A.seat.settlementId],
        );
        const gates = row?.state.alarm?.villages.find((v) => v.villageId === villageB)?.gates;
        const onB = row?.state.groups.some((g) => g.cell.x === cellB.x && g.cell.y === cellB.y);
        const past = (row?.state.day ?? 0) - WAR.flight.returnDays;
        if (row && gates && !gates.opened && !onB && gates.threatDay > past) {
          gates.threatDay = past;
          await query(
            'UPDATE journey_checkpoint SET state = $2 WHERE journey_id = $1 AND tick = $3',
            [row.id, row.state, row.tick],
          );
        }
        return events;
      },
      { timeout: 300_000, intervals: [2000], message: output },
    )
    .toEqual([true, false]);
  await expect.poll(sceneClosed, { timeout: 120_000, intervals: [2000] }).toEqual([]);

  await Promise.all(ctxs.map((ctx) => ctx.close()));
});
