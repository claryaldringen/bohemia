import { spawn, type ChildProcess } from 'node:child_process';
import path from 'node:path';
import { test, expect, type Page } from '@playwright/test';
import { E2E_ENV } from '../playwright.config';
import { useUniqueClientIp } from './helpers';
import { selectPeople, sendSelected, villageWithMen } from './journey-helpers';
import {
  found,
  newPlayer,
  pollVillage,
  query,
  villageIdOf,
  villageOnNextMap,
  villageSpots,
} from './village-helpers';

// Slib míru, posli a odtržení (plán 2026-12-11-peace-pledge – Úloha 7), hra s workerem. Čtyři hráči:
// P (pán), A (útočník, jeho vojvoda je venku na výpravě), B (vazal pána P) a C (pán rodu P v testu 2).
// Útok A (boj skupin ve scéně pokrývá group-attack.spec.ts) se do hry dostane stejnou cestou jako
// jinak – schránkou bodu výpravy A (`journey_checkpoint.outbox`: záznam `attacks`), kterou worker
// doručí (`deliverFightOutbox`). Test ji zapisuje sám (návrh Clauda: boj ve scéně by tři testy
// natáhl o desítky minut), idempotentní doručení se zapisuje opakovaně, dokud nenastane účinek.

const WORKER_DIR = path.join(import.meta.dirname, '../../worker');
let worker: ChildProcess | null = null;
let output = '';
let exited: Promise<number | null> = Promise.resolve(null);

test.describe.configure({ mode: 'serial', timeout: 600_000 });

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
  worker.kill('SIGTERM');
  const code = await Promise.race([
    exited,
    new Promise<'timeout'>((resolve) => setTimeout(() => resolve('timeout'), 30_000)),
  ]);
  if (code === 'timeout') worker.kill('SIGKILL');
  expect(code, output).toBe(0);
});

const roster: {
  pages: Page[];
  settlements: Record<'p' | 'a' | 'b' | 'c', string>;
  houses: Record<'p' | 'a' | 'b' | 'c', string>;
  players: Record<'p' | 'a' | 'b' | 'c', string>;
} = {
  pages: [],
  settlements: { p: '', a: '', b: '', c: '' },
  houses: { p: '', a: '', b: '', c: '' },
  players: { p: '', a: '', b: '', c: '' },
};

async function houseOf(settlementId: string): Promise<{ id: string; playerId: string }> {
  const [row] = await query<{ id: string; player_id: string }>(
    `SELECT h.id, h.player_id FROM house h JOIN settlement s ON s.owner_id = h.player_id
      WHERE s.id = $1 AND h.ended_at IS NULL`,
    [settlementId],
  );
  return { id: row!.id, playerId: row!.player_id };
}

/**
 * Zapíše útok `attack` do schránky bodu výpravy rodu A (worker ji při dalším kroku doručí) a opakuje
 * to, dokud nenastane účinek `done` (doručení je idempotentní, zápis do bodu, který worker zrovna
 * ukládá, by se mohl ztratit).
 */
async function deliverAttack(
  attack: { defenderHouseId: string; defenderVillageId: string },
  done: () => Promise<boolean>,
): Promise<void> {
  await expect
    .poll(
      async () => {
        if (await done()) return true;
        await query(
          `UPDATE journey_checkpoint c
              SET outbox = jsonb_build_object('villageEvents', '[]'::jsonb, 'notices', '[]'::jsonb,
                    'attacks', jsonb_build_array(jsonb_build_object(
                      'defenderHouseId', $2::text, 'defenderVillageId', $3::text,
                      'day', (c.state->>'day')::int)))
             FROM journey j
            WHERE j.id = c.journey_id AND j.status = 'active'
              AND (c.state->>'houseId') = $1`,
          [roster.houses.a, attack.defenderHouseId, attack.defenderVillageId],
        );
        return false;
      },
      { timeout: 180_000, intervals: [2000] },
    )
    .toBe(true);
}

const activeWars = (): Promise<{ house_low: string; house_high: string }[]> =>
  query(`SELECT house_low, house_high FROM war WHERE status = 'active'`, []);

/** Klik na upozornění pána otevře dialog Odvody (upozornění žije krátce – dotaz se opakuje). */
async function openLevy(page: Page, text: RegExp): Promise<ReturnType<Page['getByRole']>> {
  const dialog = page.getByRole('dialog', { name: 'Odvody' });
  await expect(async () => {
    await pollVillage(page);
    await page.getByTestId('village-notice').filter({ hasText: text }).click({ timeout: 3000 });
    await expect(dialog).toBeVisible({ timeout: 3000 });
  }).toPass({ timeout: 120_000 });
  return dialog;
}

test('příprava: čtyři hráči, vojvoda útočníka na výpravě, rody dospělé', async ({ browser }) => {
  const ctxs = await Promise.all([1, 2, 3, 4].map(() => browser.newContext()));
  for (const ctx of ctxs) await useUniqueClientIp(ctx);
  const pages = (await Promise.all(ctxs.map((ctx) => ctx.newPage()))) as [Page, Page, Page, Page];
  for (const page of pages) await page.route('**/models/**', (route) => route.abort());
  roster.pages = pages;
  const [p, a, b, c] = pages;
  // hráči po sobě – souběžné umístění sídel na mapu světa může zvolit totéž políčko
  const P = await villageWithMen(p, 'slibp', 'Svatoslav');
  const A = await villageWithMen(a, 'slibu', 'Bořivoj');
  const { seat: seatB } = await newPlayer(b, 'slibb');
  await found(b, villageSpots(seatB.landscape).dwelling, 'Ctibor');
  const { seat: seatC } = await newPlayer(c, 'slibc');
  await found(c, villageSpots(seatC.landscape).dwelling, 'Dalibor');
  roster.settlements = {
    p: P.seat.settlementId,
    a: A.seat.settlementId,
    b: seatB.settlementId,
    c: seatC.settlementId,
  };
  for (const key of ['p', 'a', 'b', 'c'] as const) {
    const house = await houseOf(roster.settlements[key]);
    roster.houses[key] = house.id;
    roster.players[key] = house.playerId;
  }
  // ochrana nových rodů skončila (war.md – Ochrana nového hráče)
  await query(
    `UPDATE house SET created_at = now() - interval '60 days', placed_at = now() - interval '60 days'
      WHERE ended_at IS NULL`,
    [],
  );
  // vojvoda A je na výpravě (muži zůstávají doma – posli); jeho výprava přijímá schránku bodu
  await selectPeople(a, [A.lordId]);
  await sendSelected(a, { x: A.dwelling.x + 45, z: A.dwelling.z });
  await expect
    .poll(
      async () =>
        (
          await query(`SELECT 1 FROM journey WHERE status = 'active' AND player_id = $1`, [
            roster.players.a,
          ])
        ).length,
    )
    .toBe(1);
});

test('slib míru: A napadne spoluvazala B, pán P vypoví útočníkovi, válka A–B běží', async () => {
  const [p] = roster.pages as [Page];
  // A a B jsou vazalové pána P (dohody zapíšeme přímo; jednání pokrývají jiné testy)
  for (const vassal of [roster.houses.a, roster.houses.b]) {
    await query(
      `INSERT INTO vassalage (lord_house_id, vassal_house_id, terms, origin, since_at, since_day)
       VALUES ($1, $2, '{}'::jsonb, 'negotiation', now(), 1)`,
      [roster.houses.p, vassal],
    );
  }
  const villageB = await villageIdOf(roster.settlements.b);
  await deliverAttack(
    { defenderHouseId: roster.houses.b, defenderVillageId: villageB },
    async () => {
      const wars = await activeWars();
      return wars.length > 0;
    },
  );

  // pán dostane upozornění „… napadl …, tvého vazala. Porušil slib míru.“ a dialog s třemi volbami
  const dialog = await openLevy(p, /Porušil slib míru/);
  const row = dialog.getByTestId('pledge-row');
  await expect(row).toBeVisible({ timeout: 30_000 });
  await expect(row.getByTestId('pledge-defender')).toBeVisible();
  await expect(row.getByTestId('pledge-none')).toBeVisible();
  await row.getByTestId('pledge-attacker').click();
  await expect(row.getByTestId('pledge-done')).toBeVisible({ timeout: 30_000 });

  // A ztratil vazalství u pána, B ho zůstalo; válka A–B běží dál
  const ended = await query<{ vassal_house_id: string; ended_at: string | null }>(
    `SELECT vassal_house_id, ended_at FROM vassalage WHERE lord_house_id = $1`,
    [roster.houses.p],
  );
  expect(ended.find((v) => v.vassal_house_id === roster.houses.a)?.ended_at).not.toBeNull();
  expect(ended.find((v) => v.vassal_house_id === roster.houses.b)?.ended_at).toBeNull();
  const pair = [roster.houses.a, roster.houses.b].sort();
  expect(await activeWars()).toEqual([{ house_low: pair[0], house_high: pair[1] }]);
});

test('napadený zvenku: posli jdou vazalovi i pánovi, pán čte „prosí o pomoc proti …“', async () => {
  const [, , b, c] = roster.pages as [Page, Page, Page, Page];
  // P je teď napadený rodem A (A už nemá pána), P má vazala B a pána C
  await query(`UPDATE war SET status = 'ended'`, []);
  // B slouží pánu P jedním mužem na 20 dní (svolání nese domluvený počet mužů)
  await query(
    `UPDATE vassalage SET terms = '{"service":{"men":1,"days":20}}'::jsonb
      WHERE lord_house_id = $1 AND vassal_house_id = $2`,
    [roster.houses.p, roster.houses.b],
  );
  await query(
    `INSERT INTO vassalage (lord_house_id, vassal_house_id, terms, origin, since_at, since_day)
     VALUES ($1, $2, '{}'::jsonb, 'negotiation', now(), 1)`,
    [roster.houses.c, roster.houses.p],
  );
  const villageP = await villageIdOf(roster.settlements.p);
  const dialogs = (kind: string, player: string): Promise<{ id: string; status: string }[]> =>
    query(`SELECT id, status FROM dialog WHERE kind = $1 AND player_id = $2`, [kind, player]);
  await deliverAttack(
    { defenderHouseId: roster.houses.p, defenderVillageId: villageP },
    async () => {
      return (
        (await dialogs('summons', roster.players.b)).length > 0 &&
        (await dialogs('help', roster.players.c)).length > 0
      );
    },
  );
  // posel nese oba vzkazy z napadené vsi (dialog je na cestě, příjemce ho zatím nevidí)
  const [summons] = await dialogs('summons', roster.players.b);
  const [help] = await dialogs('help', roster.players.c);
  expect(['carried', 'open']).toContain(summons!.status);
  expect(['carried', 'open']).toContain(help!.status);
  // válka A–P vznikla jednou
  const pair = [roster.houses.a, roster.houses.p].sort();
  expect(await activeWars()).toEqual([{ house_low: pair[0], house_high: pair[1] }]);

  // posel dojde (dny cesty mezi mapami jdou tempem výprav – doručení zastoupí zápis, jako v
  // multiplayer.spec.ts): oba dialogy se otevřou a příjemci dostanou upozornění; pro pána jmenuje
  // útočníka (`attackerName`, jak ho zapisuje `announceHelp`)
  await query(`UPDATE dialog SET status = 'open' WHERE id = ANY($1::uuid[])`, [
    [summons!.id, help!.id],
  ]);
  await query(
    `INSERT INTO player_notice (player_id, kind, payload, game_day)
     VALUES ($1, 'summons-open',
        jsonb_build_object('dialogId', $2::text, 'name', 'Svatoslav', 'men', 1, 'targetName', 'Ves'), 0),
       ($3, 'help-asked',
        jsonb_build_object('dialogId', $4::text, 'name', 'Svatoslav', 'targetName', 'Ves',
          'attackerName', 'Bořivoj', 'attackerHouseId', $5::text), 0)`,
    [roster.players.b, summons!.id, roster.players.c, help!.id, roster.houses.a],
  );
  await expect(async () => {
    await pollVillage(b);
    await expect(b.getByTestId('village-notice').filter({ hasText: 'svolává' })).toBeVisible({
      timeout: 3000,
    });
  }).toPass({ timeout: 120_000 });
  const dialog = await openLevy(c, /prosí o pomoc proti Bořivojovi\./);
  await expect(dialog.getByTestId('summons-row')).toBeVisible({ timeout: 30_000 });
  await expect(dialog.getByTestId('help-decline')).toBeVisible();
});

test('odtržení: A napadne vojvodu druhé vsi rodu, ves je cizí rod a válka běží', async () => {
  const [, a] = roster.pages as [Page, Page];
  await query(`UPDATE war SET status = 'ended'`, []);
  // druhá ves rodu A s vojvodou, který není muž hráče (`villageOnNextMap` bez `own`)
  const second = await villageOnNextMap(roster.settlements.a, 'Lhota');
  await deliverAttack(
    { defenderHouseId: roster.houses.a, defenderVillageId: second.id },
    async () => {
      const rows = await query<{ steward_house_id: string }>(
        `SELECT steward_house_id FROM stewardship
        WHERE ended_at IS NULL AND village_id = $1 AND kind = 'breakaway'`,
        [second.id],
      );
      return rows.length === 1 && (await activeWars()).length === 1;
    },
  );
  const [steward] = await query<{ steward_house_id: string; holder_house_id: string }>(
    `SELECT steward_house_id, holder_house_id FROM stewardship
      WHERE ended_at IS NULL AND village_id = $1`,
    [second.id],
  );
  expect(steward!.holder_house_id).toBe(roster.houses.a);
  const pair = [roster.houses.a, steward!.steward_house_id].sort();
  expect(await activeWars()).toEqual([{ house_low: pair[0], house_high: pair[1] }]);
  // v seznamu vsí je odtržená ves označená klíčem a hráč A se dozví, že se vojvoda odtrhl
  await pollVillage(a);
  await a.getByTestId('village-name').click();
  const entry = a.getByTestId('village-list').locator(`[data-village="${second.id}"]`);
  await expect(entry.getByTestId('breakaway-key')).toBeVisible({ timeout: 60_000 });
  const [kind] = await query<{ kind: string }>(`SELECT kind FROM house WHERE id = $1`, [
    steward!.steward_house_id,
  ]);
  expect(kind!.kind).toBe('npc');
});
