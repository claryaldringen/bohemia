import { test, expect, type Page } from '@playwright/test';
import {
  closeBook,
  openBook,
  openDomainPanel,
  openVassalsPanel,
  registerAndEnterGame,
  reopenVassalsPanel,
  sceneSettled,
  uniqueEmail,
  useUniqueClientIp,
} from './helpers';
import { linkFromLastMail } from './mail';
import {
  changeVillageState,
  confirmPlacement,
  found,
  newPlayer,
  pollVillage,
  query,
  readyScene,
  villageOnNextMap,
  villageSpots,
  withBuiltFirstDwelling,
  villageState,
  villageStateById,
  writeVillageState,
} from './village-helpers';

// Víc hráčů ve světě (vassalage.md): pozvánka → pozvaný je vazal pozvatele, pozvatel dostane
// upozornění a vazala v záložce Vazalové; cizí hráč bez pozvánky vidí oba v seznamu hráčů.

type VillageStateJson = Awaited<ReturnType<typeof villageState>>;

const SCREENSHOT = process.env.HOUSE_PANEL_SCREENSHOT;
const NEGOTIATION_SCREENSHOT = process.env.NEGOTIATION_SCREENSHOT;
const LEVY_SCREENSHOT = process.env.LEVY_SCREENSHOT;

test('pozvánka: pozvaný je vazal, pozvatel má vazala a upozornění, cizí hráč vidí oba', async ({
  browser,
}) => {
  test.setTimeout(180_000);
  // Seznam hráčů ukazuje jen nejbližších 12 rodů – rody z dřívějších testů sdílené databáze by
  // A a B mohly vytlačit, proto je tu ukončíme (zápisem konce rodu, data zůstanou).
  await query(`UPDATE house SET ended_at = now() WHERE ended_at IS NULL`, []);
  const ctxA = await browser.newContext();
  const ctxB = await browser.newContext();
  const ctxC = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  for (const ctx of [ctxA, ctxB, ctxC]) await useUniqueClientIp(ctx);
  const a = await ctxA.newPage();
  const b = await ctxB.newPage();
  const c = await ctxC.newPage();
  await a.setViewportSize({ width: 1280, height: 720 });

  // A: vstoupí do hry, založí ves (upozornění mezi hráči se doručují s dotazem na ves) a vydá
  // pozvánku
  const { seat } = await newPlayer(a, 'pozvatel');
  await found(a, villageSpots(seat.landscape).dwelling);
  // záložka Doména: přebytek všech komodit (Martin 13. 12. 2026); jídlo domény z Rodu odešlo
  const domainA = await openDomainPanel(a);
  await expect(domainA.getByTestId('domain-spare-item').first()).toBeVisible();
  // jedna tabulka přes celý list (16 komodit): řádek sídla a řádek součtu
  await expect(domainA.getByTestId('domain-table')).toHaveCount(1);
  await expect(domainA.getByTestId('domain-village-row')).toHaveCount(1);
  await expect(
    domainA.getByTestId('domain-total-row').getByTestId('domain-spare-item'),
  ).toHaveCount(16);
  // přepínač na roční přebytek (Martin 13. 12. 2026: „Dej tam select s jednotlivými roky – třeba
  // 50 let zpátky.“): výběr roku – letošek a 50 let zpátky; nová ves záznamy z loňska nemá – pomlčky
  await domainA.locator('[data-testid="domain-mode"][data-mode="yearly"]').click();
  const yearSelect = domainA.getByTestId('domain-year');
  await expect(yearSelect.locator('option')).toHaveCount(51);
  const thisYear = Number(await yearSelect.inputValue());
  await expect(domainA.locator('[data-empty]').first()).toBeVisible();
  // zásoby z konce loňska v deníku vsí → letos zatím přírůstek (méně klád než loni = úbytek)
  const domainVillage = await domainA
    .getByTestId('domain-village-row')
    .getAttribute('data-village');
  const lastYearStock = {
    grainKg: 0,
    hayKg: 0,
    cattle: { cows: 0, youngOxen: 0, trainedOxen: 0 },
    horses: 0,
    logs: 999,
    stoneM3: 0,
    wineL: 0,
    coins: 0,
    goldG: 0,
    ironBarsKg: 0,
    people: { families: 0, men: 0, women: 0 },
    laborDays: 0,
  };
  await query(
    `INSERT INTO village_year (village_id, year, day, adults, children, births, deaths,
       deaths_hunger, harvest_kg, stores_kg, hungry_days, field_m2, sown_m2, data)
     VALUES ($1, $2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, $3)`,
    [
      domainVillage,
      thisYear - 1,
      JSON.stringify({
        herds: { sheep: 0, goat: 0, pig: 0, cow: 0 },
        stewardOn: false,
        built: {},
        sonsLeft: 0,
        disasters: {},
        chronicleFull: false,
        stock: lastYearStock,
      }),
    ],
  );
  // loňský rok záznam z předloňska nemá – pomlčky; letošek čísla
  await yearSelect.selectOption(String(thisYear - 1));
  await expect(domainA.locator('[data-empty]').first()).toBeVisible();
  await yearSelect.selectOption(String(thisYear));
  await expect(domainA.locator('[data-empty]')).toHaveCount(0);
  await expect(
    domainA.getByTestId('domain-village-row').locator('[data-slot="logs"][data-negative]'),
  ).toBeVisible();
  if (process.env.DOMAIN_YEARLY_SHOT) {
    await a.screenshot({ path: process.env.DOMAIN_YEARLY_SHOT });
  }
  await domainA.locator('[data-testid="domain-mode"][data-mode="stock"]').click();
  await expect(domainA.getByTestId('domain-year')).toHaveCount(0);
  await expect(domainA.locator('[data-empty]')).toHaveCount(0);
  await expect(domainA.getByTestId('domain-village-row')).toHaveCount(1);
  await expect(domainA.getByTestId('domain-error')).toHaveCount(0);
  // bublina u ikony v pravém sloupci není oříznutá okrajem knihy (je mimo ořez, fixní)
  const lastHead = domainA.locator('thead th[data-slot]').last();
  await lastHead.locator('[tabindex]').hover();
  const tip = lastHead.locator('[role="tooltip"]');
  await expect(tip).toBeVisible();
  const tipBox = (await tip.boundingBox())!;
  const bookBox = (await a.getByTestId('book-panel').boundingBox())!;
  expect(tipBox.x + tipBox.width).toBeLessThanOrEqual(1280);
  expect(tipBox.y).toBeGreaterThan(bookBox.y);
  if (process.env.DOMAIN_SHOT) await a.screenshot({ path: process.env.DOMAIN_SHOT });
  const panelA = await openVassalsPanel(a);
  await expect(panelA.getByTestId('house-independent')).toBeVisible();
  await expect(panelA.getByTestId('house-invite-slots')).toHaveText('3');
  await panelA.getByTestId('house-invite-issue').click();
  await expect(panelA.getByTestId('house-invite-open')).toHaveCount(1);
  await expect(panelA.getByTestId('house-invite-slots')).toHaveText('2');
  const code = (await panelA.getByTestId('house-invite-code').innerText()).replace('-', '');
  expect(code).toMatch(/^[A-Z2-9]{8}$/);

  // B: registrace s kódem z odkazu
  const emailB = uniqueEmail('pozvany');
  await b.goto(`/register?pozvanka=${code}`);
  await expect(b.getByLabel('Pozvánka')).toHaveValue(code);
  await b.getByLabel('E-mail').fill(emailB);
  await b.getByLabel('Heslo').fill('pozvany-heslo-1');
  await b.getByRole('button', { name: 'Zaregistrovat se' }).click();
  await expect(b.getByText('Zkontroluj e-mail')).toBeVisible();
  // A: upozornění „přijal pozvánku“ doručí událost ze serveru hned, jak B vstoupí do hry – řádek
  // nahoře zmizí po pár sekundách, kroky B (scéna, kniha) trvají déle, a tak se na něj čeká
  // souběžně (dotaz na ves níž je jen záloha, kdyby událost nedošla)
  const invitedNotice = expect(
    a.getByTestId('village-notice').filter({ hasText: 'přijal pozvánku' }),
  ).toBeVisible({ timeout: 90_000 });
  invitedNotice.catch(() => undefined); // selhání ohlásí `await` níž
  await b.goto(await linkFromLastMail(emailB, /potvrď svůj e-mail/));
  await expect(b).toHaveURL(/\/game$/);

  // B má A v pánech
  const panelB = await openVassalsPanel(b);
  await expect(panelB.getByTestId('house-lord')).toHaveCount(1);
  await expect(panelB.getByTestId('house-independent')).toHaveCount(0);

  // A má B ve vazalech a upozornění (řádek je vidět i nad otevřenou knihou); použitá pozvánka je
  // vidět
  await pollVillage(a);
  await invitedNotice;
  // počet vazalů je u štítu záložky Vazalové v knize
  const panelA2 = await openVassalsPanel(a);
  await expect(a.getByTestId('house-vassal-count')).toHaveText('1');
  await expect(panelA2.getByTestId('house-vassal')).toHaveCount(1);
  await expect(panelA2.getByTestId('house-invite-used')).toHaveCount(1);

  // C bez kódu: nezávislý, v seznamu hráčů vidí A i B
  const emailC = await registerAndEnterGame(c, 'cizinec');
  const panelC = await openVassalsPanel(c);
  await expect(panelC.getByTestId('house-independent')).toBeVisible();
  await expect(panelC.getByTestId('house-other')).toHaveCount(2);

  // A po znovuotevření vidí i C; snímek panelu pro kontrolu vzhledu
  const panelA3 = await reopenVassalsPanel(a);
  await expect(panelA3.getByTestId('house-other')).toHaveCount(1);
  await a.mouse.move(0, 400);
  if (SCREENSHOT) await a.screenshot({ path: SCREENSHOT });

  // C ještě nemá ves, přesto mu dojde upozornění od A (dotaz na ves vrací upozornění i bez vsi)
  const idC = await houseIdOf(emailC);
  await pickPlayer(panelA3, idC);
  await panelA3.getByTestId('house-block').click();
  await expect(c.getByTestId('village-notice').filter({ hasText: 'tě zablokoval' })).toBeVisible({
    timeout: 60_000,
  });

  await Promise.all([ctxA.close(), ctxB.close(), ctxC.close()]);
});

test('strom vazalů: řetěz A → B → C – C vidí pána B a nad ním A, A vidí C pod B', async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const ctxs = await Promise.all([
    browser.newContext(),
    browser.newContext(),
    browser.newContext(),
  ]);
  for (const ctx of ctxs) await useUniqueClientIp(ctx);
  const [a, b, c] = (await Promise.all(ctxs.map((ctx) => ctx.newPage()))) as [Page, Page, Page];
  for (const page of [a, b, c]) await page.setViewportSize({ width: 1280, height: 720 });
  const emails = [
    await registerAndEnterGame(a, 'stroma'),
    await registerAndEnterGame(b, 'stromb'),
    await registerAndEnterGame(c, 'stromc'),
  ];
  const [idA, idB, idC] = (await Promise.all(emails.map(houseIdOf))) as [string, string, string];

  // řetěz dohod zapíšeme přímo (pozvánky a jednání pokrývají jiné testy)
  for (const [lord, vassal] of [
    [idA, idB],
    [idB, idC],
  ]) {
    await query(
      `INSERT INTO vassalage (lord_house_id, vassal_house_id, terms, origin, since_at, since_day)
       VALUES ($1, $2, '{}', 'negotiation', now(), 1)`,
      [lord, vassal],
    );
  }

  // první snímek scény blokuje stránku na několik sekund (sceneSettled) – dotaz na rod při
  // otevření záložky by pak nestihl odpovědět v limitu kroku, a tak se čeká na scény předem
  await Promise.all([sceneSettled(a), sceneSettled(c)]);

  // C: přímý pán B, pán pána A o patro výš (vassalage.md – Přehled pána, family-tree.md)
  const panelC = await openVassalsPanel(c);
  await expect(panelC.getByTestId('house-independent')).toHaveCount(0);
  await expect(panelC.getByTestId('house-lord')).toHaveCount(1);
  await expect(panelC.getByTestId('house-lord')).toHaveAttribute('data-house-id', idB);
  await expect(panelC.getByTestId('house-overlord')).toHaveCount(1);
  await expect(panelC.getByTestId('house-overlord')).toHaveAttribute('data-house-id', idA);
  await expect(panelC.getByTestId('house-overlord-entry')).toHaveAttribute('data-depth', '2');

  // A: vazal B a pod ním C
  const panelA = await openVassalsPanel(a);
  await expect(panelA.getByTestId('house-vassal')).toHaveCount(1);
  await expect(panelA.getByTestId('house-vassal')).toHaveAttribute('data-house-id', idB);
  await expect(panelA.getByTestId('house-subvassal')).toHaveCount(1);
  await expect(panelA.getByTestId('house-subvassal')).toHaveAttribute('data-house-id', idC);
  await expect(panelA.getByTestId('house-subvassal-entry')).toHaveAttribute('data-depth', '2');

  await Promise.all(ctxs.map((ctx) => ctx.close()));
});

/**
 * Upozornění vsi hráče po dotazu na ves; `click` ho rovnou otevře. Upozornění se přináší jednou
 * a v rozhraní mizí po pár sekundách, takže po každém dotazu se čeká jen krátce na jeho zobrazení
 * (a klik jde hned) a dotaz se případně zopakuje – jediný dotaz pod zátěží někdy čerstvé
 * upozornění nepřinese (sloučí se s běžícím dotazem), ale čekání na zobrazení v jedné smyčce
 * s dotazy by upozornění nechalo vypršet dřív, než ho test uvidí.
 */
async function noticeAfterPoll(page: Page, text: string, click = false): Promise<void> {
  const notice = page.getByTestId('village-notice').filter({ hasText: text }).first();
  // kniha je modální – řádek upozornění pod jejím závojem kliknout nejde
  if (click) await closeBook(page);
  const deadline = Date.now() + 90_000;
  for (;;) {
    await pollVillage(page);
    try {
      await notice.waitFor({ state: 'visible', timeout: 5_000 });
      if (click) await notice.click({ timeout: 3_000 });
      return;
    } catch (error) {
      if (Date.now() > deadline) throw error;
    }
  }
}

async function houseIdOf(email: string): Promise<string> {
  const [row] = await query<{ id: string }>(
    `SELECT h.id FROM house h JOIN "user" u ON u.id = h.player_id
      WHERE u.email = $1 AND h.ended_at IS NULL`,
    [email],
  );
  if (!row) throw new Error(`Hráč ${email} nemá rod.`);
  return row.id;
}

/** Klikne na cizího hráče v seznamu a vrátí lištu jeho akcí. */
async function pickPlayer(
  panel: ReturnType<Page['getByRole']>,
  houseId: string,
): Promise<ReturnType<Page['getByTestId']>> {
  await panel.locator(`[data-testid="house-other"][data-house-id="${houseId}"]`).click();
  const actions = panel.getByTestId('house-actions');
  await expect(actions).toBeVisible();
  return actions;
}

async function send(panel: ReturnType<Page['getByRole']>, message: string): Promise<void> {
  await panel.getByTestId('terms-message').fill(message);
  await panel.getByTestId('terms-submit').click();
}

test('jednání: nabídka, protinávrh, přijetí; odmítnutí s pauzou; blokování', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  await query(`UPDATE house SET ended_at = now() WHERE ended_at IS NULL`, []);
  const ctxs = await Promise.all([
    browser.newContext(),
    browser.newContext(),
    browser.newContext(),
  ]);
  for (const ctx of ctxs) await useUniqueClientIp(ctx);
  const [a, b, c] = (await Promise.all(ctxs.map((ctx) => ctx.newPage()))) as [Page, Page, Page];
  for (const page of [a, b, c]) await page.setViewportSize({ width: 1280, height: 720 });
  const emailA = await registerAndEnterGame(a, 'jedna');
  const emailB = await registerAndEnterGame(b, 'jednb');
  const emailC = await registerAndEnterGame(c, 'jednc');
  const idB = await houseIdOf(emailB);
  const idC = await houseIdOf(emailC);
  const idA = await houseIdOf(emailA);

  // A nabídne vazalství B (pečeť + vzkaz); do dokončení odpovědi je nabídka zašedlá
  const panelA = await openVassalsPanel(a);
  const barA = await pickPlayer(panelA, idB);
  await barA.getByTestId('house-offer').click();
  await send(panelA, 'Pojď pod můj prapor');
  await expect(panelA.getByTestId('house-negotiation')).toHaveAttribute('data-my-turn', 'false');
  await expect(panelA.getByTestId('negotiation-withdraw')).toBeVisible();
  await pickPlayer(panelA, idB);
  await expect(panelA.getByTestId('house-offer')).toBeDisabled();
  await expect(panelA.getByTestId('house-offer')).toHaveAttribute('data-reason', 'Jednáte už.');

  // B vidí nabídku se vzkazem a dá protinávrh
  const panelB = await reopenVassalsPanel(b);
  const cardB = panelB.getByTestId('house-negotiation');
  await expect(cardB).toHaveAttribute('data-my-turn', 'true');
  await expect(cardB.getByTestId('house-negotiation-message')).toHaveText('Pojď pod můj prapor');
  await b.mouse.move(0, 400);
  if (NEGOTIATION_SCREENSHOT) await b.screenshot({ path: NEGOTIATION_SCREENSHOT });
  await cardB.getByTestId('negotiation-counter').click();
  await send(panelB, 'Souhlasím, ale pamatuj na mě');
  await expect(panelB.getByTestId('house-negotiation')).toHaveAttribute('data-my-turn', 'false');

  // A přijme protinávrh → B má A v pánech, A má B ve vazalech
  const panelA2 = await reopenVassalsPanel(a);
  await expect(panelA2.getByTestId('house-negotiation')).toHaveAttribute('data-my-turn', 'true');
  await panelA2.getByTestId('negotiation-accept').click();
  await expect(panelA2.getByTestId('house-vassal')).toHaveCount(1);
  await expect(panelA2.getByTestId('house-negotiation')).toHaveCount(0);
  const panelB2 = await reopenVassalsPanel(b);
  await expect(panelB2.getByTestId('house-lord')).toHaveCount(1);
  await expect(panelB2.getByTestId('house-independent')).toHaveCount(0);

  // A nabídne vazalství C; C odmítne → A má pauzu a u kurzoru důvod
  const panelA3 = await reopenVassalsPanel(a);
  const barA3 = await pickPlayer(panelA3, idC);
  await barA3.getByTestId('house-offer').click();
  await send(panelA3, 'Přidej se');
  // panel rodu si stav načte jen při otevření – C ho otevře, až je nabídka uložená (jako u B)
  await expect(panelA3.getByTestId('house-negotiation')).toHaveAttribute('data-my-turn', 'false');
  const panelC = await reopenVassalsPanel(c);
  await expect(panelC.getByTestId('house-negotiation')).toHaveAttribute('data-my-turn', 'true');
  await panelC.getByTestId('negotiation-reject').click();
  await expect(panelC.getByTestId('house-negotiation')).toHaveCount(0);
  const panelA4 = await reopenVassalsPanel(a);
  const barA4 = await pickPlayer(panelA4, idC);
  await expect(barA4.getByTestId('house-offer')).toBeDisabled();
  await barA4.getByTestId('house-offer').hover({ force: true });
  await expect(
    barA4.getByTestId('house-offer').locator('xpath=..').getByTestId('rights-reason'),
  ).toHaveText('Odmítl – zkus zítra.');

  // C zablokuje A → A vidí „Zablokoval tě.“ (blokování má přednost před pauzou)
  const panelC2 = await reopenVassalsPanel(c);
  const barC = await pickPlayer(panelC2, idA);
  await barC.getByTestId('house-block').click();
  // blokování je uložené, až ho panel C ukáže (lišta se po kliknutí zavře – vybrat znovu)
  await expect((await pickPlayer(panelC2, idA)).getByTestId('house-unblock')).toBeVisible();
  const panelA5 = await reopenVassalsPanel(a);
  const barA5 = await pickPlayer(panelA5, idC);
  await expect(barA5.getByTestId('house-offer')).toHaveAttribute('data-reason', 'Zablokoval tě.');
  await expect(barA5.getByTestId('house-request')).toHaveAttribute('data-reason', 'Zablokoval tě.');

  // C blokování zruší → A smí zase nabízet
  const panelC3 = await reopenVassalsPanel(c);
  const barC2 = await pickPlayer(panelC3, idA);
  await expect(barC2.getByTestId('house-block')).toHaveCount(0);
  await barC2.getByTestId('house-unblock').click();
  await expect((await pickPlayer(panelC3, idA)).getByTestId('house-block')).toBeVisible();
  const panelA6 = await reopenVassalsPanel(a);
  const barA6 = await pickPlayer(panelA6, idC);
  await expect(barA6.getByTestId('house-request')).not.toHaveAttribute(
    'data-reason',
    'Zablokoval tě.',
  );

  await Promise.all(ctxs.map((ctx) => ctx.close()));
});

const TERMS_SCREENSHOT = process.env.TERMS_SCREENSHOT;

test('podmínky vazalství: ikony v panelu, nové podmínky odmítnuty, vypovězení', async ({
  browser,
}) => {
  // dva hráči (registrace, scéna, založení vsi) – pod zátěží stroje 240 s nestačí
  test.setTimeout(480_000);
  await query(`UPDATE house SET ended_at = now() WHERE ended_at IS NULL`, []);
  const ctxs = await Promise.all([browser.newContext(), browser.newContext()]);
  for (const ctx of ctxs) await useUniqueClientIp(ctx);
  const [a, b] = (await Promise.all(ctxs.map((ctx) => ctx.newPage()))) as [Page, Page];
  for (const page of [a, b]) await page.setViewportSize({ width: 1280, height: 720 });
  const { seat } = await newPlayer(a, 'podmra');
  await found(a, villageSpots(seat.landscape).dwelling);
  const emailB = await registerAndEnterGame(b, 'podmrb');
  // B se po umístění načte znovu – jednat až po prvním vykreslení scény, jinak panel B po přijetí
  // v limitu 5 s nestihne ukázat pána (pomalý první snímek zablokuje stránku)
  await sceneSettled(b);
  const idB = await houseIdOf(emailB);

  // A nabídne B vazalství s dávkou obilí a vojenskou službou
  const panelA = await openVassalsPanel(a);
  const bar = await pickPlayer(panelA, idB);
  await bar.getByTestId('house-offer').click();
  await panelA.getByTestId('terms-add-tribute').click();
  await panelA.getByTestId('term-tribute-grainKg').fill('300');
  await panelA.getByTestId('terms-add-service').click();
  await panelA.getByTestId('term-service-men').fill('2');
  await panelA.getByTestId('term-service-days').fill('20');
  await panelA.getByTestId('terms-submit').click();
  // nabídka je uložená – jinak by B panel otevřel dřív a jednání v něm nebylo
  await expect(panelA.getByTestId('house-negotiation')).toHaveAttribute('data-my-turn', 'false');

  // B vidí řádky jako ikony a přijme
  const panelB = await reopenVassalsPanel(b);
  await expect(panelB.getByTestId('term-row-tribute')).toBeVisible();
  await expect(panelB.getByTestId('term-row-service')).toContainText('2 × 20');
  await panelB.getByTestId('negotiation-accept').click();
  await expect(panelB.getByTestId('house-lord')).toHaveCount(1);

  // A: u B ikony podmínek
  const panelA2 = await reopenVassalsPanel(a);
  const entry = panelA2.getByTestId('house-vassal-entry');
  await expect(entry.locator('[data-chip="tribute-grainKg"]')).toContainText('300');
  await expect(entry.locator('[data-chip="service"]')).toContainText('2 × 20');
  await a.mouse.move(0, 400);
  if (TERMS_SCREENSHOT) await a.screenshot({ path: TERMS_SCREENSHOT });

  // A dá nové podmínky, B odmítne → podmínky beze změny
  await panelA2.getByTestId('house-vassal').click();
  await panelA2.getByTestId('agreement-new-terms').click();
  await panelA2.getByTestId('term-tribute-grainKg').fill('900');
  await panelA2.getByTestId('terms-submit').click();
  // protinávrh je uložený – jinak by B panel otevřel dřív a jednání v něm nebylo
  await expect(panelA2.getByTestId('house-negotiation')).toHaveAttribute('data-my-turn', 'false');
  const panelB2 = await reopenVassalsPanel(b);
  await expect(panelB2.getByTestId('house-negotiation')).toHaveAttribute('data-my-turn', 'true');
  await panelB2.getByTestId('negotiation-reject').click();
  await expect(panelB2.getByTestId('house-negotiation')).toHaveCount(0);
  const panelA3 = await reopenVassalsPanel(a);
  await expect(
    panelA3.getByTestId('house-vassal-entry').locator('[data-chip="tribute-grainKg"]'),
  ).toContainText('300');

  // B vypoví → A ho nemá ve vazalech a dostane upozornění
  await panelB2.getByTestId('house-lord').click();
  await panelB2.getByTestId('agreement-renounce').click();
  await panelB2.getByTestId('renounce-message').fill('Dost bylo');
  await panelB2.getByTestId('renounce-confirm').click();
  await expect(panelB2.getByTestId('house-independent')).toBeVisible();
  await noticeAfterPoll(a, 'skončilo vypovězením');
  const panelA4 = await reopenVassalsPanel(a);
  await expect(panelA4.getByTestId('house-vassal')).toHaveCount(0);

  await Promise.all(ctxs.map((ctx) => ctx.close()));
});

test('Odvody 1. 11.: vazal ubere obilí a odešle, pán dostane upozornění a přesýpací hodiny zmizí', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  await query(`UPDATE house SET ended_at = now() WHERE ended_at IS NULL`, []);
  const ctxs = await Promise.all([browser.newContext(), browser.newContext()]);
  for (const ctx of ctxs) await useUniqueClientIp(ctx);
  const [a, b] = (await Promise.all(ctxs.map((ctx) => ctx.newPage()))) as [Page, Page];
  for (const page of [a, b]) await page.setViewportSize({ width: 1280, height: 720 });
  const { seat: seatA } = await newPlayer(a, 'odvoda');
  await found(a, villageSpots(seatA.landscape).dwelling);
  const { email: emailB, seat: seatB } = await newPlayer(b, 'odvodb');
  await found(b, villageSpots(seatB.landscape).dwelling, 'Ctibor');
  const idB = await houseIdOf(emailB);

  // A nabídne B vazalství s dávkou obilí, B přijme
  const panelA = await openVassalsPanel(a);
  const bar = await pickPlayer(panelA, idB);
  await bar.getByTestId('house-offer').click();
  await panelA.getByTestId('terms-add-tribute').click();
  await panelA.getByTestId('term-tribute-grainKg').fill('6');
  await panelA.getByTestId('terms-submit').click();
  const panelB = await reopenVassalsPanel(b);
  await panelB.getByTestId('negotiation-accept').click();
  await expect(panelB.getByTestId('house-lord')).toHaveCount(1);

  // 1. 11.: dialog Odvody zapíšeme přímo do databáze (otevírá ho worker, viz testy jádra)
  const [row] = await query<{ id: string; player_id: string }>(
    `SELECT v.id, h.player_id FROM vassalage v JOIN house h ON h.id = v.vassal_house_id
      WHERE v.vassal_house_id = $1 AND v.ended_at IS NULL`,
    [idB],
  );
  if (!row) throw new Error('Dohoda chybí.');
  await query(
    `INSERT INTO dialog (player_id, kind, key, ref_id, year, body)
     VALUES ($1, 'levy', $2, $3, 500, '{}'::jsonb)`,
    [row.player_id, `levy:${row.id}:500`, row.id],
  );

  // čerstvá ves nemá společnou práci, z níž se platí doprava dávky – dopřejeme jí ji zápisem
  await changeVillageState(seatB.settlementId, (s) => ({ ...s, commonLaborYearly: 30 }));

  // pán vidí u vazala přesýpací hodiny
  const panelA2 = await reopenVassalsPanel(a);
  await expect(panelA2.getByTestId('house-levy-wait')).toBeVisible();

  // vazal otevře dialog z pečeti, ubere obilí na 2 kg a odešle
  const panelB2 = await reopenVassalsPanel(b);
  await panelB2.getByTestId('house-levy-open').click();
  const dialog = b.getByRole('dialog', { name: 'Odvody' });
  await expect(dialog).toBeVisible();
  // posuvník obilí podle testId – má-li ves mince, je v dialogu i řádek mincí (napřed mince)
  await dialog.locator('[data-testid$="-slider-grainKg"]').fill('2');
  await dialog.locator('textarea').fill('Tuhá zima');
  await b.mouse.move(0, 400);
  if (LEVY_SCREENSHOT) await b.screenshot({ path: LEVY_SCREENSHOT });
  await dialog.getByRole('button', { name: 'Odeslat' }).click();
  await expect(dialog.locator('[data-testid$="-sent"]')).toBeVisible({ timeout: 30_000 });

  // pán dostane upozornění se vzkazem a hodiny zmizí
  await pollVillage(a);
  await expect(a.getByTestId('village-notice').filter({ hasText: 'posílá odvod' })).toContainText(
    'Tuhá zima',
    { timeout: 60_000 },
  );
  const panelA3 = await reopenVassalsPanel(a);
  await expect(panelA3.getByTestId('house-levy-wait')).toHaveCount(0);

  await Promise.all(ctxs.map((ctx) => ctx.close()));
});

test('pomoc na žádost: B požádá A o obilí, A dá půjčku, B přijme → zásilka a řádek splátky v Odvodech', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  await query(`UPDATE house SET ended_at = now() WHERE ended_at IS NULL`, []);
  const ctxs = await Promise.all([browser.newContext(), browser.newContext()]);
  for (const ctx of ctxs) await useUniqueClientIp(ctx);
  const [a, b] = (await Promise.all(ctxs.map((ctx) => ctx.newPage()))) as [Page, Page];
  for (const page of [a, b]) await page.setViewportSize({ width: 1280, height: 720 });
  const { seat: seatA } = await newPlayer(a, 'pomoca');
  await found(a, villageSpots(seatA.landscape).dwelling);
  const { email: emailB, seat: seatB } = await newPlayer(b, 'pomocb');
  await found(b, villageSpots(seatB.landscape).dwelling, 'Ctibor');
  const idB = await houseIdOf(emailB);

  // A přijme B za vazala (holá přísaha)
  const panelA = await openVassalsPanel(a);
  const bar = await pickPlayer(panelA, idB);
  await bar.getByTestId('house-offer').click();
  await panelA.getByTestId('terms-submit').click();
  const panelB = await reopenVassalsPanel(b);
  await panelB.getByTestId('negotiation-accept').click();
  await expect(panelB.getByTestId('house-lord')).toHaveCount(1);

  // čerstvá ves nemá společnou práci, z níž se platí doprava – dopřejeme ji věřiteli
  await changeVillageState(seatA.settlementId, (s) => ({ ...s, commonLaborYearly: 30 }));

  // B požádá pána o pomoc: 6 kg obilí
  await panelB.getByTestId('house-lord').click();
  await panelB.getByTestId('agreement-request-aid').click();
  await panelB.getByTestId('term-aid-request-grainKg').fill('6');
  await panelB.getByTestId('terms-message').fill('Neúroda');
  await panelB.getByTestId('terms-submit').click();

  // A odpoví půjčkou se splátkou
  const panelA2 = await reopenVassalsPanel(a);
  await expect(panelA2.getByTestId('house-negotiation')).toHaveAttribute('data-my-turn', 'true');
  await panelA2.getByTestId('negotiation-counter').click();
  await panelA2.getByTestId('terms-aid-loan').click();
  await expect(panelA2.getByTestId('term-loan-year-0')).toBeVisible();
  await panelA2.getByTestId('terms-submit').click();

  // B půjčku přijme
  const panelB2 = await reopenVassalsPanel(b);
  await expect(panelB2.getByTestId('house-negotiation')).toHaveAttribute('data-my-turn', 'true');
  await expect(panelB2.getByTestId('term-row-loan')).toBeVisible();
  await panelB2.getByTestId('negotiation-accept').click();
  await expect(panelB2.getByTestId('house-negotiation')).toHaveCount(0);

  // vznikla půjčka a zásilka z věřitelovy vsi, se dnem příjezdu
  const [loan] = await query<{ id: string; year: number }>(
    `SELECT id, (schedule->0->>'year')::int AS year FROM loan WHERE debtor_house_id = $1`,
    [idB],
  );
  expect(loan).toBeDefined();
  const shipments = await query<{ arrives_day: number }>(
    `SELECT s.arrives_day FROM shipment s JOIN village v ON v.id = s.from_village_id
      WHERE v.settlement_id = $1`,
    [seatA.settlementId],
  );
  expect(shipments).toHaveLength(1);
  expect(shipments[0]!.arrives_day).toBeGreaterThan(0);

  // další Odvody: worker otevře dialog splátky (zde zápisem) a B ho vidí jako řádek splátky
  const [owner] = await query<{ player_id: string }>(`SELECT player_id FROM house WHERE id = $1`, [
    idB,
  ]);
  await query(
    `INSERT INTO dialog (player_id, kind, key, ref_id, year, body)
     VALUES ($1, 'repay', $2, $3, $4, '{}'::jsonb)`,
    [owner!.player_id, `repay:${loan!.id}:${loan!.year}`, loan!.id, loan!.year],
  );
  await query(
    `INSERT INTO player_notice (player_id, kind, payload, game_day)
     VALUES ($1, 'levy-pending', '{"lordName":"Pán","years":1,"loan":true}'::jsonb, 0)`,
    [owner!.player_id],
  );
  // zpráva do kroniky (pozvaný se rozehrál) do záložky Upozornění nepatří (absence.md – Upozornění
  // jen to, na co je potřeba reagovat)
  await query(
    `INSERT INTO player_notice (player_id, kind, payload, game_day)
     VALUES ($1, 'invitee-played', '{}'::jsonb, 0)`,
    [owner!.player_id],
  );
  await closeBook(b);
  await pollVillage(b);
  await b.getByTestId('village-notice').filter({ hasText: 'splátky' }).click();
  const dialog = b.getByRole('dialog', { name: 'Odvody' });
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('[data-testid$="-kind"]')).toBeVisible();

  // záložka Upozornění knihy: uložené upozornění (už doručené jako řádek) je v historii, nové
  // a s číslem u knihy; klik na knihu s nepřečtenými otevře rovnou Upozornění (web-ui.md – Kniha)
  await b.keyboard.press('Escape');
  await expect(b.getByTestId('notices-unread')).toBeVisible();
  await b.getByTestId('book-toggle').click();
  await expect(b.getByTestId('book-tab-notices')).toHaveAttribute('aria-selected', 'true');
  const noticesPanel = b.getByTestId('notices-panel');
  await expect(noticesPanel).toBeVisible();
  const entry = noticesPanel.getByTestId('notice-entry').filter({ hasText: 'splátku půjčky' });
  await expect(entry).toHaveAttribute('data-unread', 'true');
  await expect(
    noticesPanel.getByTestId('notice-entry').filter({ hasText: 'rozehrál' }),
  ).toHaveCount(0);
  // stavy vsi k reakci (např. stáda se nevejdou do ohrad) číslo u knihy počítají, dokud trvají
  // (web-ui.md – Panel Upozornění); přečtené uložené upozornění už ne
  const states = await noticesPanel.getByTestId('notice-action').count();
  await b.getByTestId('book-close').click();
  await expect(noticesPanel).toHaveCount(0);
  if (states === 0) await expect(b.getByTestId('notices-unread')).toHaveCount(0);
  else await expect(b.getByTestId('notices-unread')).toHaveText(String(states));
  // zkratka U otevře knihu na Upozorněních a druhým stiskem ji zavře
  await b.keyboard.press('u');
  await expect(noticesPanel).toBeVisible();
  await b.keyboard.press('u');
  await expect(b.getByTestId('book-panel')).toHaveCount(0);

  await Promise.all(ctxs.map((ctx) => ctx.close()));
});

test('obchod mezi hráči: A nabídne C obilí za klády, C přijme → oba mají dialog, A pošle celé, C míň', async ({
  browser,
}) => {
  // dva hráči (registrace, scéna, založení vsi) – pod zátěží stroje 240 s nestačí
  test.setTimeout(480_000);
  await query(`UPDATE house SET ended_at = now() WHERE ended_at IS NULL`, []);
  const ctxs = await Promise.all([browser.newContext(), browser.newContext()]);
  for (const ctx of ctxs) await useUniqueClientIp(ctx);
  const [a, c] = (await Promise.all(ctxs.map((ctx) => ctx.newPage()))) as [Page, Page];
  for (const page of [a, c]) await page.setViewportSize({ width: 1280, height: 720 });
  const { email: emailA, seat: seatA } = await newPlayer(a, 'obchoda');
  await found(a, villageSpots(seatA.landscape).dwelling, 'Bořivoj');
  const { email: emailC, seat: seatC } = await newPlayer(c, 'obchodc');
  await found(c, villageSpots(seatC.landscape).dwelling, 'Dalibor');
  const idC = await houseIdOf(emailC);
  const idA = await houseIdOf(emailA);

  // čerstvé vsi nemají společnou práci, z níž se platí doprava – dopřejeme ji oběma
  for (const settlementId of [seatA.settlementId, seatC.settlementId]) {
    await changeVillageState(settlementId, (s) => ({ ...s, commonLaborYearly: 30 }));
  }
  // C má co poslat za obilí: čerstvá ves nemá žádné klády
  await changeVillageState(seatC.settlementId, (s) => ({ ...s, woodLogs: 10 }));

  // A nabídne C obchod bez vazalství: dá 6 kg obilí, dostane 4 klády
  const panelA = await openVassalsPanel(a);
  const bar = await pickPlayer(panelA, idC);
  await bar.getByTestId('house-trade').click();
  await panelA.getByTestId('term-trade-give-grainKg').fill('6');
  await panelA.getByTestId('term-trade-get-logs').fill('4');
  await panelA.getByTestId('terms-submit').click();
  // nabídka je uložená – jinak by C panel otevřel dřív a jednání v něm nebylo
  await expect(panelA.getByTestId('house-negotiation')).toHaveAttribute('data-my-turn', 'false');

  // C vidí obchod z druhé strany (dá klády, dostane obilí) a přijme
  const panelC = await reopenVassalsPanel(c);
  const card = panelC.getByTestId('house-negotiation');
  await expect(card).toHaveAttribute('data-my-turn', 'true');
  await expect(card.getByTestId('term-row-trade')).toBeVisible();
  await panelC.getByTestId('negotiation-accept').click();
  await expect(panelC.getByTestId('house-negotiation')).toHaveCount(0);
  // obchod nevyžaduje vazalství
  await expect(panelC.getByTestId('house-lord')).toHaveCount(0);

  // oba mají dialog odeslání
  const dialogs = await query<{ player_id: string }>(
    `SELECT player_id FROM dialog WHERE kind = 'trade-send' AND status = 'open'`,
    [],
  );
  expect(dialogs).toHaveLength(2);

  // Oba otevřou dialog z upozornění hned za sebou – upozornění se přináší jednou a v rozhraní
  // mizí po pár sekundách, takže na druhého se nesmí čekat, až první dokončí odeslání.
  await noticeAfterPoll(a, 'čeká odeslání zboží', true);
  await noticeAfterPoll(c, 'čeká odeslání zboží', true);

  // A pošle celé
  const dialogA = a.getByRole('dialog', { name: 'Odvody' });
  await expect(dialogA).toBeVisible();
  await dialogA.locator('input[type="range"]').fill('6');
  await dialogA.getByRole('button', { name: 'Odeslat' }).click();
  await expect(dialogA.locator('[data-testid$="-sent"]')).toBeVisible({ timeout: 30_000 });

  // C pošle míň (2 z 4 klád)
  const dialogC = c.getByRole('dialog', { name: 'Odvody' });
  await expect(dialogC).toBeVisible();
  await dialogC.locator('input[type="range"]').fill('2');
  await dialogC.getByRole('button', { name: 'Odeslat' }).click();
  await expect(dialogC.locator('[data-testid$="-sent"]')).toBeVisible({ timeout: 30_000 });

  // zásilky vznikly: A → C obilí, C → A klády; upozornění dorazila
  const shipments = await query<{ purpose: string; to_village: string }>(
    `SELECT s.purpose, v.settlement_id AS to_village FROM shipment s
       JOIN village v ON v.id = s.to_village_id WHERE s.purpose = 'trade'`,
    [],
  );
  expect(shipments.map((s) => s.to_village).sort()).toEqual(
    [seatA.settlementId, seatC.settlementId].sort(),
  );
  await noticeAfterPoll(c, 'zboží z obchodu');
  await noticeAfterPoll(a, 'Míň, než bylo domluveno');
  expect(idA).not.toBe(idC);

  await Promise.all(ctxs.map((ctx) => ctx.close()));
});

test('správa cizí vsi: A svěří B ves, B v ní postaví pole, A ho odvolá → ves zmizí z přepínače B', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  await query(`UPDATE house SET ended_at = now() WHERE ended_at IS NULL`, []);
  const ctxs = await Promise.all([browser.newContext(), browser.newContext()]);
  for (const ctx of ctxs) await useUniqueClientIp(ctx);
  const [a, b] = (await Promise.all(ctxs.map((ctx) => ctx.newPage()))) as [Page, Page];
  for (const page of [a, b]) await page.setViewportSize({ width: 1280, height: 720 });
  const { seat: seatA } = await newPlayer(a, 'spravaa');
  const spotsA = villageSpots(seatA.landscape);
  await found(a, spotsA.dwelling, 'Bořivoj');
  const { email: emailB, seat: seatB } = await newPlayer(b, 'spravab');
  await found(b, villageSpots(seatB.landscape).dwelling, 'Dalibor');
  const idB = await houseIdOf(emailB);
  const [villageA] = await query<{ id: string; name: string }>(
    `SELECT id, name FROM village WHERE settlement_id = $1`,
    [seatA.settlementId],
  );
  const [villageB] = await query<{ id: string; name: string }>(
    `SELECT id, name FROM village WHERE settlement_id = $1`,
    [seatB.settlementId],
  );

  // A nabídne B vazalství i správu své vsi
  const panelA = await openVassalsPanel(a);
  const bar = await pickPlayer(panelA, idB);
  await bar.getByTestId('house-offer').click();
  await panelA.getByTestId('terms-add-stewardship').click();
  await expect(panelA.getByTestId('term-stewardship-select')).toHaveValue(villageA!.id);
  await panelA.getByTestId('terms-submit').click();
  // nabídka je uložená – jinak by B rod otevřel dřív a jednání v něm nebylo
  await expect(panelA.getByTestId('house-negotiation')).toHaveAttribute('data-my-turn', 'false');

  // B přijme → správa vsi A je živá
  const panelB = await reopenVassalsPanel(b);
  await expect(panelB.getByTestId('house-negotiation')).toHaveAttribute('data-my-turn', 'true');
  await expect(panelB.getByTestId('term-row-stewardship')).toBeVisible();
  await panelB.getByTestId('negotiation-accept').click();
  await expect(panelB.getByTestId('house-negotiation')).toHaveCount(0);
  const live = await query<{ village_id: string }>(
    `SELECT village_id FROM stewardship WHERE ended_at IS NULL`,
    [],
  );
  expect(live.map((s) => s.village_id)).toEqual([villageA!.id]);

  // B ves A v přepínači s klíčem; přepne na ni a postaví pole (pod zámkem držitele)
  await b.reload();
  const name = b.getByTestId('village-name');
  await expect(name).toHaveText(villageB!.name, { timeout: 30_000 });
  await name.click();
  const list = b.getByTestId('village-list');
  const entry = list.locator(`[data-village="${villageA!.id}"]`);
  await expect(entry.getByTestId('steward-key')).toBeVisible();
  await entry.getByTestId('village-select').click();
  await expect(readyScene(b)).toBeVisible({ timeout: 60_000 });
  await expect(name).toHaveText(villageA!.name, { timeout: 30_000 });
  await b.keyboard.press('c');
  await confirmPlacement(b, { kind: 'squares', cells: spotsA.cells });
  await expect.poll(async () => (await villageState(seatA.settlementId)).fields.length).toBe(1);

  // A odvolá B: správa skončí, vazalství trvá
  const panelA2 = await reopenVassalsPanel(a);
  await panelA2.getByTestId(`steward-dismiss-${villageA!.id}`).click();
  await expect
    .poll(async () => (await query(`SELECT 1 FROM stewardship WHERE ended_at IS NULL`, [])).length)
    .toBe(0);
  const agreements = await query(
    `SELECT 1 FROM vassalage WHERE ended_at IS NULL AND vassal_house_id = $1`,
    [idB],
  );
  expect(agreements).toHaveLength(1);

  // B už ves A v přepínači nemá a otevře zase svou vlastní
  await b.reload();
  await expect(name).toHaveText(villageB!.name, { timeout: 30_000 });
  await name.click();
  await expect(list.locator(`[data-village="${villageA!.id}"]`)).toHaveCount(0);
  await expect(list.getByRole('option')).toHaveCount(1);
  // pole zůstalo, další akce B ve vsi A už nejsou
  expect((await villageState(seatA.settlementId)).fields).toHaveLength(1);

  await Promise.all(ctxs.map((ctx) => ctx.close()));
});

test('povýšení vesničana: hráč povýší rolníka pro druhou ves bez vojvody → NPC vazal v panelu rodu a ves má klíč', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  await query(`UPDATE house SET ended_at = now() WHERE ended_at IS NULL`, []);
  const ctx = await browser.newContext();
  await useUniqueClientIp(ctx);
  const page = await ctx.newPage();
  await page.setViewportSize({ width: 1280, height: 720 });
  const { email, seat: seatA } = await newPlayer(page, 'povyseni');
  await found(page, villageSpots(seatA.landscape).dwelling, 'Bořivoj');
  const houseId = await houseIdOf(email);
  // Rod bez dalších mužů: synové zakladatelů (16–18 let mimo nástupce) by jinak sami odešli za
  // vojvodu do druhé vsi (seniorate.md – Kdo, `appointCandidate`) a ta by povýšeného nepotřebovala.
  await changeVillageState(seatA.settlementId, (st) => ({
    ...st,
    people: st.people.filter((p) => p.line !== true || p.id === st.dynasty!.lordId),
  }));

  // druhá ves hráče je bez vojvody (přímý zápis do bohemia_test) a čeká na vojvodu
  const second = await villageOnNextMap(seatA.settlementId, 'Lhota');
  const [secondRow] = await query<{ settlement_id: string }>(
    `SELECT settlement_id FROM village WHERE id = $1`,
    [second.id],
  );
  const empty: VillageStateJson = await villageStateById(second.id);
  for (const p of empty.people) delete p.line;
  empty.dynasty = {
    lordId: null,
    lords: [{ id: 1, fromDay: 0, toDay: empty.lastDay }],
    endedDay: empty.lastDay,
  };
  empty.awaitingLord = { sinceDay: empty.lastDay };
  await writeVillageState(secondRow!.settlement_id, empty);

  // v první vsi přibude dospělý rolník (muž mimo rod vojvody)
  const state = await villageState(seatA.settlementId);
  const lord = state.people.find((p) => p.id === state.dynasty!.lordId)!;
  const farmerId = Math.max(...state.people.map((p) => p.id)) + 1;
  const farmer = { ...lord, id: farmerId, bornDay: state.lastDay - 30 * 365 };
  delete farmer.line;
  delete farmer.name;
  delete farmer.spouseId;
  delete farmer.arms;
  state.people.push(farmer);
  state.nextId = Math.max(state.nextId, farmerId + 1);
  await writeVillageState(seatA.settlementId, state);
  await pollVillage(page);

  await page.evaluate((id) => window.__bohemiaE2E!.selectPerson!(id), farmerId);
  const selection = page.getByTestId('selection-panel');
  await expect(selection.getByTestId('selection-person-ennoble')).toBeVisible({ timeout: 30_000 });
  await selection.getByTestId('selection-person-ennoble').click();

  // vznikl NPC rod, holá přísaha a správa; muž z první vsi odešel
  await expect
    .poll(async () => (await query(`SELECT 1 FROM house WHERE kind = 'npc'`, [])).length)
    .toBe(1);
  const agreements = await query<{ origin: string; terms: unknown }>(
    `SELECT origin, terms FROM vassalage WHERE ended_at IS NULL AND lord_house_id = $1`,
    [houseId],
  );
  expect(agreements).toEqual([{ origin: 'ennoble', terms: {} }]);
  // jen správy vsí tohoto hráče – po jiném testu (správa cizí vsi) může v DB zůstat jiná
  const stewards = await query<{ village_id: string; kind: string }>(
    `SELECT st.village_id, st.kind FROM stewardship st
       JOIN village v ON v.id = st.village_id
       JOIN settlement s ON s.id = v.settlement_id
       JOIN "user" u ON u.id = s.owner_id
      WHERE st.ended_at IS NULL AND u.email = $1`,
    [email],
  );
  expect(stewards).toEqual([{ village_id: second.id, kind: 'npc' }]);
  expect((await villageState(seatA.settlementId)).people.some((p) => p.id === farmerId)).toBe(
    false,
  );

  // v panelu rodu je NPC vazal; ves v přepínači má klíč
  const panel = await reopenVassalsPanel(page);
  await expect(panel.getByTestId('house-vassal')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await page.getByTestId('village-name').click();
  const entry = page.getByTestId('village-list').locator(`[data-village="${second.id}"]`);
  await expect(entry.getByTestId('npc-steward-key')).toBeVisible();
  await ctx.close();
});

test('válka: nový rod je pod ochranou, po jejím vypršení A opoví válku C → C vidí upozornění a oštěpy v liště', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  await query(`UPDATE house SET ended_at = now() WHERE ended_at IS NULL`, []);
  const ctxs = await Promise.all([browser.newContext(), browser.newContext()]);
  for (const ctx of ctxs) await useUniqueClientIp(ctx);
  const [a, c] = (await Promise.all(ctxs.map((ctx) => ctx.newPage()))) as [Page, Page];
  for (const page of [a, c]) await page.setViewportSize({ width: 1280, height: 720 });
  const { seat: seatA } = await newPlayer(a, 'valkaa');
  await found(a, villageSpots(seatA.landscape).dwelling, 'Bořivoj');
  const { email: emailC, seat: seatC } = await newPlayer(c, 'valkac');
  await found(c, villageSpots(seatC.landscape).dwelling, 'Dalibor');
  const idC = await houseIdOf(emailC);

  // čerstvý rod je chráněn: opověď zašedlá s důvodem
  const panelA = await openVassalsPanel(a);
  const bar = await pickPlayer(panelA, idC);
  await expect(bar.getByTestId('house-war')).toBeDisabled();
  await expect(bar.getByTestId('house-war')).toHaveAttribute(
    'data-reason',
    /je pod ochranou ještě \d+ (den|dny|dní)\./,
  );

  // ochrana vyprší (rody jsou „staré“ 30 dní – založené i umístěné na mapu světa, ochrana nováčka
  // běží od umístění, newcomers.md) → opověď projde
  await query(
    `UPDATE house SET created_at = now() - interval '30 days', placed_at = now() - interval '30 days'
      WHERE ended_at IS NULL`,
    [],
  );
  const panelA2 = await reopenVassalsPanel(a);
  const bar2 = await pickPlayer(panelA2, idC);
  await expect(bar2.getByTestId('house-war')).toBeEnabled();
  await bar2.getByTestId('house-war').click();
  await panelA2.getByTestId('terms-message').fill('Chci na vás jít');
  await panelA2.getByTestId('terms-submit').click();

  // A má v liště jednu válku; oštěpy otevřou knihu na záložce Válka s řádkem
  await expect(a.getByTestId('war-count')).toHaveAttribute('data-wars', '1', { timeout: 30_000 });
  await closeBook(a); // kniha je modální – lišta pod jejím závojem kliknout nejde
  await a.getByTestId('war-toggle').click();
  await expect(a.getByTestId('book-tab-war')).toHaveAttribute('aria-selected', 'true');
  await expect(a.getByTestId('book-title')).toHaveText('Válka');
  await expect(a.getByTestId('war-row')).toHaveCount(1);

  // C dostane upozornění a vidí oštěpy s jednou válkou
  // upozornění mizí po pár sekundách – dotaz se opakuje, dokud ho C nezachytí
  await expect(async () => {
    await pollVillage(c);
    await expect(c.getByTestId('village-notice').filter({ hasText: 'opověděl válku' })).toBeVisible(
      {
        timeout: 2_000,
      },
    );
  }).toPass({ timeout: 60_000, intervals: [500] });
  await expect(c.getByTestId('war-count')).toHaveAttribute('data-wars', '1');
  await Promise.all(ctxs.map((ctx) => ctx.close()));
});

test('mír: A a C jsou ve válce, C nabídne mír s poplatkem, A přijme → válka skončila mírem a C má dialog poplatku', async ({
  browser,
}) => {
  // dva hráči (registrace, scéna, založení vsi) – pod zátěží stroje 240 s nestačí
  test.setTimeout(480_000);
  await query(`UPDATE house SET ended_at = now() WHERE ended_at IS NULL`, []);
  const ctxs = await Promise.all([browser.newContext(), browser.newContext()]);
  for (const ctx of ctxs) await useUniqueClientIp(ctx);
  const [a, c] = (await Promise.all(ctxs.map((ctx) => ctx.newPage()))) as [Page, Page];
  for (const page of [a, c]) await page.setViewportSize({ width: 1280, height: 720 });
  const { email: emailA, seat: seatA } = await newPlayer(a, 'mira');
  await found(a, villageSpots(seatA.landscape).dwelling, 'Bořivoj');
  const { email: emailC, seat: seatC } = await newPlayer(c, 'mirc');
  await found(c, villageSpots(seatC.landscape).dwelling, 'Dalibor');
  const idC = await houseIdOf(emailC);
  const idA = await houseIdOf(emailA);

  // ochrana vyprší (i od umístění na mapu světa – newcomers.md) a A opoví válku C
  await query(
    `UPDATE house SET created_at = now() - interval '30 days', placed_at = now() - interval '30 days'
      WHERE ended_at IS NULL`,
    [],
  );
  const panelA = await openVassalsPanel(a);
  const bar = await pickPlayer(panelA, idC);
  await bar.getByTestId('house-war').click();
  await panelA.getByTestId('terms-submit').click();
  await expect(a.getByTestId('war-count')).toHaveAttribute('data-wars', '1', { timeout: 30_000 });

  // C nabídne mír s poplatkem 4 kg obilí, který zaplatí sám
  await expect
    .poll(
      async () => {
        await pollVillage(c);
        return c.getByTestId('war-count').getAttribute('data-wars', { timeout: 5_000 });
      },
      { timeout: 90_000 },
    )
    .toBe('1');
  await openBook(c, 'war');
  await c.getByTestId('war-offer-peace').click();
  // jedinou vsi rodu postoupit nejde (poslední mapa) – volba je zašedlá
  await c.getByTestId('peace-cede-side').selectOption('own');
  await expect(c.getByTestId('peace-cede-village')).toBeDisabled();
  await c.getByTestId('peace-cede-side').selectOption('none');
  await c.getByTestId('peace-fee').fill('4');
  await c.getByTestId('peace-send').click();
  // formulář se zavře hned a nabídka se posílá na pozadí – počkat, až je jednání uložené,
  // jinak by A panel otevřel dřív a jednání v něm nebylo
  await expect
    .poll(
      async () =>
        (
          await query(
            `SELECT 1 FROM negotiation WHERE status = 'open'
              AND party_low = ANY($1) AND party_high = ANY($1)`,
            [[idA, idC]],
          )
        ).length,
      { timeout: 30_000 },
    )
    .toBe(1);

  // A vidí mírové jednání a přijme
  const panelA2 = await reopenVassalsPanel(a);
  const card = panelA2.getByTestId('house-negotiation');
  await expect(card).toHaveAttribute('data-my-turn', 'true');
  await expect(card.getByTestId('term-row-peace')).toBeVisible();
  await panelA2.getByTestId('negotiation-accept').click();
  await expect(panelA2.getByTestId('house-negotiation')).toHaveCount(0);

  // válka skončila mírem, C má otevřený dialog poplatku
  const wars = await query<{ status: string }>(
    `SELECT status FROM war WHERE house_low = ANY($1) AND house_high = ANY($1)`,
    [[idA, idC]],
  );
  expect(wars).toEqual([{ status: 'peace' }]);
  const dialogs = await query<{ kind: string }>(
    `SELECT kind FROM dialog WHERE status = 'open' AND player_id = (SELECT player_id FROM house WHERE id = $1)`,
    [idC],
  );
  expect(dialogs).toEqual([{ kind: 'fee-send' }]);
  await noticeAfterPoll(c, 'Mír s');
  await Promise.all(ctxs.map((ctx) => ctx.close()));
});

test('rozsudek pána: spoluvazal žaluje druhého, ten se vyjádří, pán rozhodne náhradou → obžalovaný má dialog', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  await query(`UPDATE house SET ended_at = now() WHERE ended_at IS NULL`, []);
  const ctxs = await Promise.all([
    browser.newContext(),
    browser.newContext(),
    browser.newContext(),
  ]);
  for (const ctx of ctxs) await useUniqueClientIp(ctx);
  const [lord, plaintiff, defendant] = (await Promise.all(ctxs.map((ctx) => ctx.newPage()))) as [
    Page,
    Page,
    Page,
  ];
  for (const page of [lord, plaintiff, defendant]) {
    await page.setViewportSize({ width: 1280, height: 720 });
  }
  const { email: emailL, seat: seatL } = await newPlayer(lord, 'soudp');
  await found(lord, villageSpots(seatL.landscape).dwelling, 'Bořivoj');
  const { email: emailP, seat: seatP } = await newPlayer(plaintiff, 'soudz');
  await found(plaintiff, villageSpots(seatP.landscape).dwelling, 'Dalibor');
  const { email: emailD, seat: seatD } = await newPlayer(defendant, 'soudo');
  await found(defendant, villageSpots(seatD.landscape).dwelling, 'Ctibor');
  const [idL, idP, idD] = await Promise.all([
    houseIdOf(emailL),
    houseIdOf(emailP),
    houseIdOf(emailD),
  ]);

  // oba jsou vazalové pána (dohody zapíšeme přímo; jednání pokrývají jiné testy)
  for (const vassal of [idP, idD]) {
    await query(
      `INSERT INTO vassalage (lord_house_id, vassal_house_id, terms, origin, since_at, since_day)
       VALUES ($1, $2, '{}', 'negotiation', now(), 1)`,
      [idL, vassal],
    );
  }
  // obžalovaný má co dát
  await changeVillageState(seatD.settlementId, (s) => ({ ...s, commonLaborYearly: 30 }));

  // žalobce podá žalobu na spoluvazala
  const panelP = await openVassalsPanel(plaintiff);
  await panelP.getByTestId(`fellow-complain-${idD}`).click();
  await panelP.getByTestId('complaint-text').fill('Vzal mi obilí.');
  await panelP.getByTestId('complaint-submit').click();
  await expect(panelP.getByTestId('dispute-card')).toBeVisible();

  // obžalovaný se vyjádří
  const panelD = await reopenVassalsPanel(defendant);
  await expect(panelD.getByTestId('dispute-message')).toContainText('Vzal mi obilí.');
  await panelD.getByTestId('statement-text').fill('Půjčil jsem si ho.');
  await panelD.getByTestId('statement-submit').click();

  // pán vidí žalobu i vyjádření a vynese rozsudek: náhrada 6 kg obilí
  await pollVillage(lord);
  await expect(lord.getByTestId('village-notice').filter({ hasText: 'žaluje' })).toBeVisible({
    timeout: 60_000,
  });
  const panelL = await reopenVassalsPanel(lord);
  const card = panelL.getByTestId('dispute-card');
  await expect(card.getByTestId('dispute-statement')).toContainText('Půjčil jsem si ho.');
  await card.getByTestId('verdict-grainKg').fill('6');
  await card.getByTestId('verdict-submit').click();

  // obžalovaný má dialog rozsudku a upozornění
  await expect
    .poll(
      async () =>
        (
          await query<{ player_id: string }>(
            `SELECT player_id FROM dialog WHERE kind = 'judgment' AND status = 'open'`,
            [],
          )
        ).length,
      { timeout: 30_000 },
    )
    .toBe(1);
  await pollVillage(defendant);
  await expect(
    defendant.getByTestId('village-notice').filter({ hasText: 'uložil náhradu' }),
  ).toBeVisible({ timeout: 60_000 });

  await Promise.all(ctxs.map((ctx) => ctx.close()));
});

test('zajatec: věznitel ho vidí ve dvorci a popraví (druhým stiskem) → rozhodnutí je zapsané', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  await query(`UPDATE house SET ended_at = now() WHERE ended_at IS NULL`, []);
  const ctx = await browser.newContext();
  await useUniqueClientIp(ctx);
  const a = await ctx.newPage();
  await a.setViewportSize({ width: 1280, height: 720 });
  const { seat } = await newPlayer(a, 'zajatec');
  const spots = villageSpots(seat.landscape);
  await found(a, spots.dwelling, 'Bořivoj');

  // zajatec připravený přímým zápisem do stavu vsi (zajetí z tažení je pokryté unit testy)
  const [row] = await query<{ id: string }>(`SELECT id FROM village WHERE settlement_id = $1`, [
    seat.settlementId,
  ]);
  const villageId = row!.id;
  const state = withBuiltFirstDwelling(await villageState(seat.settlementId));
  Object.assign(state, {
    prisoners: [
      {
        id: 'e2e:7',
        ref: { villageId, personId: 7 },
        name: 'Ctibor',
        sinceDay: state.lastDay,
      },
    ],
  });
  await writeVillageState(seat.settlementId, state);
  await pollVillage(a);
  await a.keyboard.press('r');
  const panel = a.getByTestId('selection-panel');
  await expect
    .poll(
      async () => {
        const point = await a.evaluate(
          (p) => window.__bohemiaE2E!.projectToScreen!(p.x, p.z),
          spots.dwelling,
        );
        if (!point) return null;
        await a.mouse.move(point.x - 3, point.y);
        await a.mouse.click(point.x, point.y);
        return panel.getByTestId('prisoner').count();
      },
      { timeout: 30_000 },
    )
    .toBe(1);

  // Propustit není (groups.md, řádek 40) a starý zajatec bez výpravy se neprodává; poprava druhým
  // stiskem – rozhodnutí se zapíše jednou (klíč zajetí)
  await expect(panel.getByTestId('prisoner-release')).toHaveCount(0);
  await expect(panel.getByTestId('prisoner-sell')).toHaveCount(0);
  await panel.getByTestId('prisoner-execute').click();
  await panel.getByTestId('prisoner-execute').click();
  await expect
    .poll(
      async () =>
        (
          await query<{ decision: string }>(`SELECT decision FROM prisoner WHERE id = 'e2e:7'`, [])
        )[0]?.decision,
      { timeout: 30_000 },
    )
    .toBe('executed');
  await ctx.close();
});

test('svolání: pán ve válce svolá vazala rohem, vazal dialog vidí, potvrdí a pán dostane upozornění', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  await query(`UPDATE house SET ended_at = now() WHERE ended_at IS NULL`, []);
  const ctxs = await Promise.all([browser.newContext(), browser.newContext()]);
  for (const ctx of ctxs) await useUniqueClientIp(ctx);
  const [a, b] = (await Promise.all(ctxs.map((ctx) => ctx.newPage()))) as [Page, Page];
  for (const page of [a, b]) await page.setViewportSize({ width: 1280, height: 720 });
  const { email: emailA, seat: seatA } = await newPlayer(a, 'svolania');
  await found(a, villageSpots(seatA.landscape).dwelling, 'Bořivoj');
  const { email: emailB, seat: seatB } = await newPlayer(b, 'svolanib');
  await found(b, villageSpots(seatB.landscape).dwelling, 'Ctibor');
  const idA = await houseIdOf(emailA);
  const idB = await houseIdOf(emailB);

  // B je vazalem A se službou 1 muže na 20 dní; A válčí s NPC rodem (zápis do databáze)
  await query(
    `INSERT INTO vassalage (lord_house_id, vassal_house_id, terms, origin, since_at, since_day)
     VALUES ($1, $2, '{"service":{"men":1,"days":20}}'::jsonb, 'negotiation', now(), 0)`,
    [idA, idB],
  );
  const [npc] = await query<{ id: string }>(
    `INSERT INTO house (kind, created_at) VALUES ('npc', now()) RETURNING id`,
    [],
  );
  const [low, high] = [idA, npc!.id].sort();
  await query(
    `INSERT INTO war (house_low, house_high, how, status, started_at, started_day, last_clash_day)
     VALUES ($1, $2, 'declared', 'active', now(), 0, 0)`,
    [low, high],
  );

  // A otevře knihu na záložce Válka, rohem rozbalí vazaly – štít s odhadem, do roku 1350 jezdci (groups.md –
  // 12j, 12l) – zvolí u B maximum (přepínač ∞) a svolá ho
  await pollVillage(a);
  await openBook(a, 'war');
  const war = a.getByTestId('war-panel');
  await expect(war.getByTestId('war-row')).toHaveCount(1, { timeout: 30_000 });
  await war.getByTestId('war-summon').click();
  await expect(war.getByTestId('war-vassal-shield')).toHaveAttribute('data-riders', 'true', {
    timeout: 30_000,
  });
  await expect(war.getByTestId('war-summon-count')).toHaveValue('1');
  await war.getByTestId('war-summon-max').click();
  await expect(war.getByTestId('war-summon-max')).toHaveAttribute('aria-pressed', 'true');
  // při maximu pole počtu zmizí
  await expect(war.getByTestId('war-summon-count')).toHaveCount(0);
  await war.getByTestId('war-summon-vassal').click();
  // Svolání nese posel ze vsi A (docs/code/war.md – Svolání): dialog vznikne na cestě a vazal ho
  // nevidí. Server actions jednoho klienta jdou za sebou, takže svolání čeká za načtením, které
  // záložka Válka spustila při otevření (rod, průchody, ochrana) – proto čekání na zápis.
  const carried = (): Promise<{ id: string }[]> =>
    query<{ id: string }>(
      `SELECT id FROM dialog WHERE kind = 'summons' AND status = 'carried'
        AND player_id = (SELECT player_id FROM house WHERE id = $1)`,
      [idB],
    );
  await expect.poll(async () => (await carried()).length, { timeout: 60_000 }).toBe(1);
  await expect(war.getByTestId('war-summon-error')).toHaveCount(0);
  const [{ max }] = (await query<{ max: string | null }>(
    `SELECT body->>'max' AS max FROM dialog WHERE kind = 'summons' AND status = 'carried'`,
    [],
  )) as [{ max: string | null }];
  expect(max).toBe('true');
  // pán vidí, na koho se čeká (bod 29): posel nese svolání do vsi B
  const waitsOfB = war.getByTestId('war-summon-wait');
  await expect(waitsOfB).toHaveCount(1, { timeout: 30_000 });
  await expect(waitsOfB).toHaveAttribute('data-stage', 'messenger');
  // posel dojde – bez workeru (projekt chromium) ho doručení kroku výpravy zastoupí zápisem
  // (`summonsArrived`: dialog se otevře, vazal dostane upozornění, kolik mužů a kam)
  const [summons] = await carried();
  await query(`UPDATE dialog SET status = 'open' WHERE id = $1`, [summons!.id]);
  await query(
    `INSERT INTO player_notice (player_id, kind, payload, game_day)
     VALUES ((SELECT player_id FROM house WHERE id = $1), 'summons-open',
       jsonb_build_object('dialogId', $2::text, 'name', 'Bořivoj', 'men', 1, 'targetName', 'Ves'), 0)`,
    [idB, summons!.id],
  );

  // vazal odpověď ještě neposlal – pán to uvidí po novém načtení svolání
  await war.getByTestId('war-summon').click();
  await war.getByTestId('war-summon').click();
  await expect(war.getByTestId('war-summon-wait')).toHaveAttribute('data-stage', 'answer', {
    timeout: 30_000,
  });

  // B dostane upozornění „Bořivoj svolává 1 muže do vsi …“, otevře z něj dialog s předvybraným
  // mužem – pán chce všechny (∞) – a odešle
  await closeBook(b);
  await pollVillage(b);
  const notice = b.getByTestId('village-notice').filter({ hasText: 'svolává' });
  await expect(notice).toBeVisible({ timeout: 60_000 });
  await notice.click();
  const dialog = b.getByRole('dialog', { name: 'Odvody' });
  await expect(dialog.getByTestId('summons-row')).toBeVisible({ timeout: 30_000 });
  await expect(dialog.getByTestId('summons-man').first()).toBeChecked();
  await expect(dialog.getByTestId('summons-count')).toHaveAttribute('data-max', 'true');
  await expect(dialog.getByTestId('summons-count')).toContainText('/∞');
  await dialog.getByTestId('summons-send').click();
  await expect(dialog.getByTestId('summons-sent')).toBeVisible({ timeout: 30_000 });

  // pán vidí „Ctibor poslal … muže.“ (na maximum rozhodl vazal sám, kolik pošle)
  await pollVillage(a);
  await expect(a.getByTestId('village-notice').filter({ hasText: 'Ctibor poslal' })).toBeVisible({
    timeout: 60_000,
  });
  // na posla ani odpověď se už nečeká – muži B jsou na cestě (nebo už dorazili)
  await war.getByTestId('war-summon').click();
  await war.getByTestId('war-summon').click();
  await expect(
    war
      .getByTestId('war-summon-wait')
      .and(a.locator('[data-stage="road"]'))
      .or(war.getByTestId('war-summon-done')),
  ).toBeVisible({ timeout: 30_000 });
  await Promise.all(ctxs.map((ctx) => ctx.close()));
});

test('ochrana: vazal požádá pána o ochranu, pán pošle muže rodu, vazal je ve vsi vidí', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  await query(`UPDATE house SET ended_at = now() WHERE ended_at IS NULL`, []);
  const ctxs = await Promise.all([browser.newContext(), browser.newContext()]);
  for (const ctx of ctxs) await useUniqueClientIp(ctx);
  const [a, b] = (await Promise.all(ctxs.map((ctx) => ctx.newPage()))) as [Page, Page];
  for (const page of [a, b]) await page.setViewportSize({ width: 1280, height: 720 });
  const { email: emailA, seat: seatA } = await newPlayer(a, 'ochranaa');
  await found(a, villageSpots(seatA.landscape).dwelling, 'Bořivoj');
  const { email: emailB, seat: seatB } = await newPlayer(b, 'ochranab');
  await found(b, villageSpots(seatB.landscape).dwelling, 'Ctibor');
  const idA = await houseIdOf(emailA);
  const idB = await houseIdOf(emailB);
  await query(
    `INSERT INTO vassalage (lord_house_id, vassal_house_id, terms, origin, since_at, since_day)
     VALUES ($1, $2, '{}'::jsonb, 'negotiation', now(), 0)`,
    [idA, idB],
  );

  // B na záložce Válka sepjatýma rukama požádá pána o ochranu zobrazené vsi
  await pollVillage(b);
  await openBook(b, 'war');
  const warB = b.getByTestId('war-panel');
  await expect(warB.getByTestId('war-guards')).toHaveText('0', { timeout: 30_000 });
  await warB.getByTestId('war-request-protection').click();
  // tlačítko zašedne, až server žádost přijme (upozornění pánovi už je zapsané)
  await expect(warB.getByTestId('war-request-protection')).toBeDisabled({ timeout: 30_000 });
  await expect(warB.getByTestId('war-protection-error')).toHaveCount(0);

  // A dostane „Ctibor žádá o ochranu.“, na záložce Válka pošle k vsi vazala jednoho muže rodu
  await pollVillage(a);
  await expect(a.getByTestId('village-notice').filter({ hasText: 'žádá o ochranu' })).toBeVisible({
    timeout: 60_000,
  });
  await openBook(a, 'war');
  const warA = a.getByTestId('war-panel');
  const row = warA.getByTestId('war-guard-village').first();
  await expect(row).toBeVisible({ timeout: 30_000 });
  await row.getByTestId('war-guard-send').click();
  await expect(warA.getByTestId('war-protection-error')).toHaveCount(0);
  await expect(row.getByTestId('war-guard-sent')).toHaveText('1', { timeout: 30_000 });

  // B o dny cesty později (cesta mezi mapami tempem výprav – podle toho, jak daleko sídla padla)
  // vidí muže pána ve vsi
  const [arrival] = await query<{ day: number }>(
    `SELECT i.day FROM village_inbox i JOIN village v ON v.id = i.village_id
     WHERE v.settlement_id = $1 AND i.body->>'kind' = 'guests-arrive'`,
    [seatB.settlementId],
  );
  const shift = arrival!.day + 2 - (await villageState(seatB.settlementId)).lastDay;
  await query(
    `INSERT INTO player_time_offset (player_id, offset_days)
       SELECT id, $2 FROM "user" WHERE email = $1`,
    [emailB, Math.max(30, shift)],
  );
  // kniha B zůstala otevřená na záložce Válka od žádosti – počet strážných je živý: obnoví se s daty vsi
  // (dotaz na ves dopočte dny cesty s novým posunem času), bez zavření a nového otevření knihy
  await expect(warB.getByTestId('war-guards')).toHaveText('0');
  await expect
    .poll(
      async () => {
        await pollVillage(b);
        return warB.getByTestId('war-guards').textContent();
      },
      { timeout: 60_000, intervals: [2000] },
    )
    .toBe('1');
  const st = await villageState(seatB.settlementId);
  expect((st.guests ?? []).filter((g) => g.kind === 'protection')).toHaveLength(1);
  await Promise.all(ctxs.map((ctx) => ctx.close()));
});
