# Kupecká ekonomika – měšec karavany, ceny z vlastní potřeby a svíčky – implementační plán

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Kupecká karavana přiveze do světa omezený měšec mincí, rozdělí ho na zastávky, vykupuje
zboží drahé vůči váze do své nosnosti (otroci nesou 25 kg a jedí), cestou přeprodává, kde je dráž;
cena dne počítá vlastní potřebu vsi u všeho zboží a vosk se spotřebovává na svíčky v kostele
a ve dvorci.

**Architecture:**

- **Dva agregáty, jedna smyčka vyúčtování.** Karavana ve světě (`MerchantCaravan`, jsonb
  `merchant_caravan.body`) drží měšec, náklad a nákupní ceny; kupec na trhu vsi (`MarketVisitor`
  ve stavu vsi) dostane zápisem schránky `merchants-arrive` **díl zastávky** (mince, náklad
  k prodeji, díl nosnosti, počet jedlíků) a při odjezdu zapíše do stavu vsi **vyúčtování**
  (`VillageState.caravanLedger`). Souhrn vsi (`village.digest`) ho nese a krok světa karavan si ho
  přečte z fakt map (`CaravanRepository.maps()` – jako mor vsi), vrátí mince a náklad do karavany.
  Fakta jsou z okamžiku kroku (vzor moru a mýt); ves, která kupce zpracuje pozdě (spící hráč),
  vrátí díl později – karavana do té doby počítá jen s mincemi v ruce.
- **Cena dne** (`priceTotals` v `market.ts`) bere u hostitele místo nabídky a seznamu celou zásobu
  (S) a vlastní potřebu (D = zásoba − nabídka + seznam); co ves opravdu prodá, dál určuje
  `marketStance`.
- **Svíčky** jsou krok zboží vsi (`waresDay`) jako pití vína: napřed kostel s knězem, pak dvorec;
  roční potřeba vosku jde do postoje trhu.

**Tech Stack:** TypeScript 6 (strict), `packages/game` (doména, use-casy, Vitest), `packages/db`
(Drizzle adaptér `caravan-repository.ts`, `test:db`), `apps/web` (HUD, React 19), skript měření
v `apps/web/scripts/`.

**Spec:** `docs/design/markets.md` – Kupecká karavana – co veze a kupuje (Martin 6. 12. 2026),
body 1–6; mění Měšec kupců bez dna (27. 11. 2026), navazuje na Karavana jí / Jídlo na cestu
a Rozhodnutí plánu mostů, mýta a karavan (body 4, 6, 9). `docs/design/hides-honey.md` – Spotřeba
vosku – svíčky (Martin 6. 12. 2026). Mapy kódu: `docs/code/village-trade.md` (Trh – ceny, Cizí
kupci ve vsi, Karavany kupců – svět), `docs/code/world.md` (Tok karavan, schránka vsí),
`docs/code/village-livestock.md` (zboží vsi – `waresDay`), `docs/code/village-wine.md` (vzor
přijímání a rozhraní vína).

## Rozhodnutí plánu (návrh Clauda – úloha 6 je zapíše do markets.md, sekce „Rozhodnutí plánu kupecké ekonomiky“)

Co řekl Martin, je v návrzích s datem; tady jsou jen doplňky, které implementace potřebuje.

1. **Vlastní potřeba v ceně dne (bod 6)** – u hostitele jde do S celá zásoba (`villageGoodStock`)
   a do D vlastní potřeba = zásoba − nabídka + seznam z `marketStance`. Rozdíl D − S je tedy stejný
   jako dnes (seznam − nabídka), jen se dělí větším D + S: ves s velkou zásobou vůči potřebě hýbe
   cenou méně, ves, které zboží chybí, ho zdraží. Lidé (`PEOPLE_GOODS` včetně otroků), mince
   a zlato zůstávají na nabídce a seznamu (zásoba lidí není zboží – návrh Clauda). Co ves prodá,
   se nemění – dál jen nabídka `marketStance`.
2. **Maso, sýr a luštěniny** – vlastní potřeba je celá zásoba: uzené ves rozkládá do zkažení
   (1. 9., vždy před zabíjačkou 1. 11. – `daysUntilMeatEnd`), sýr a luštěniny jsou ve výhledu jídla
   (`grainAheadForOutlookKg` s nimi počítá – prodej by rozbil pojistku obilí). `withCaravanFood`
   zaniká: ves je kupcům zvlášť nenabízí; kupec je koupí jen od výprav, které je na trh přivezou
   (Otázka 1). ~~Neprodá~~ – **Martin 7. 12. 2026** (Otázka 1): „To si musí vyhodnotit vesnice - vyžije
   i z obilí a kupci mohou za maso nabídnout zajímavou cenu“ – ves je kupcům prodá, kolik jich nahradí obilí nad pojistkou (Úloha 1b – Odpověď na otázku 1).
3. **Náhrada levnějším jídlem (Karavana jí)** – plán jídla na cestu (`caravanFoodPlan`) bere ceny
   trhu: potravina v pořadí šlechty se plánuje jako dnes, ale energie se jí započte jen
   × min(1, P0 ÷ P) – zbytek přechází na další potravinu, nakonec obilí. Kolik kupec za cenu dne
   opravdu koupí, dál krátí `merchantDemand` stejným poměrem – nic se nezkrátí dvakrát.
4. **Měšec karavany** = cena plného nákladu za výchozí ceny v poměru seznamu (Martin 6. 12. 2026:
   „Ano takhle to zní dobře“): `caravanPurse()` = ⌊Σ seznam × P0 × `CARAVANS.loadKg` ÷ Σ seznam ×
   `carryKg`⌋. Nosnost `CARAVANS.loadKg` = 4 čtyřkoláky (8 zvířat = 4 spřežení, `CARTS.loadKg`
   800 kg) + 8 lidí × `TRADE.porterKg` 25 kg = **3 400 kg**; měšec dnešního seznamu
   (zlato 1 000 g, med 100, víno 300, vosk 24, kožešiny 60, otroci 10) = **3 360 mincí**, ≈ 87 %
   hodnoty na zlato. Číslo se ověří měřením (úloha 6).
5. **Díl zastávky** (bod 4; Martin 6. 12. 2026: „Ano, rozděl měšec na zastávky“) – zastávka = ves
   s tržním dnem (mapa se dvěma vsemi jsou dvě zastávky). Díl = ⌊mince v ruce ÷ zastávky před
   karavanou včetně této⌋ (počítá se jako `foodDays` – vsi na zbytku plánu bez vsí s morem, o kterém
   kupci vědí). Ve vsi platí kupec napřed jídlo na cestu a seno (nutnost, nejvýš 30 dní), zbytek
   dílu mezi zboží ze seznamu váhou seznam × P0: kupec chce zboží g nejvýš (díl × váha_g − už
   zaplacené za g) ÷ cena dne v mincích – za dvojnásobnou cenu polovinu. Kupec z jízdního řádu
   (dny před převodem na karavany) a kupec, který stojí na trhu z doby před změnou, platí dál
   z měšce bez dna (beze změny kódu).
6. **Mince kupců hladinou nehýbou** – bod 4 Měšce kupců bez dna platí dál: mince kupce zdraží
   zboží, které shání (přes poptávku dílu), a hladinu trhu hýbou, až je ves utratí. Mince
   z prodeje zbroje a nákladu jdou do měšce (bod 3: „za prodané zboží jí přibývá“); co karavana
   při výjezdu má, odjede ze světa.
7. **Mýto platí karavana z měšce.** Nemá-li na mýto dost mincí, otočí se (jako by mýto bylo
   dražší než objížďka); nemůže-li se otočit, zaplatí, co má. Mince mýta dál dostane ves hlídky.
8. **Dovoz beze změny:** zbroj a víno (`MERCHANTS.goods`) vzniknou s kupcem v každé vsi a neprodané
   s odjezdem zaniknou jako dnes (Martin 3. 12. 2026 „Obojí“ – kupci víno vezou i shánějí; bod 5
   „zbroj do světa veze dál“). Do nosnosti se nepočítají.
9. **Kupec kupuje podle preferencí, prodává cokoli, co veze** (bod 5): kupuje jen zboží ze seznamu
   `MERCHANTS.wants` (preference = váhy dílu), jídlo a seno – šperky nejsou zboží, kupec je bere
   jako zlato a výhodu dává šperkař (gold.md – Pravidla 4, Martin); náklad koupený cestou nabídne ve vsi,
   kde je cena dne v mincích vyšší než jeho průměrná nákupní cena, jinak ho veze dál (Otázka 3). **Otázka 3 –
   Martin 7. 12. 2026:** „Ať ho klidně nakoupí. Zrovna železo je skaldné“ – kupec kupuje navíc skladné zboží na
   přeprodej (markets.md – Rozhodnutí plánu kupecké ekonomiky, bod 16).
10. **Nosnost a pořadí nakládky** – díl nosnosti zastávky = volná nosnost ÷ zastávky před karavanou
    (jako mince). Když nosnost nestačí, kupec nakládá napřed zboží s nejvyšší cenou na kg
    (cena dne ÷ `carryKg`; zlato a otroci nic neváží). Jídlo a seno se do nosnosti nepočítají
    (sní se cestou). Náklad k prodeji se mezi vsi jedné mapy dělí rovným dílem, kusové zboží
    (`PIECE_GOODS`) po celých kusech, zbytek první vsi.
11. **Otroci karavany** (Martin 6. 12. 2026): každý přidá `TRADE.porterKg` 25 kg nosnosti a jí –
    jedlíci = 8 lidí + otroci; potřeba energie roste s jedlíky, víno a med na příděl šlechty
    jen pro 8 lidí karavany. Kupuje je z dílu zastávky jako ostatní zboží – „průběžně“ vychází
    z dělení měšce na zastávky. Otroky dál neprodává (vsi je nekupují).
12. **Vyúčtování** (`caravanLedger`) – při odjezdu kupce karavany: mince, které mu zbyly, koupené
    zboží a zaplacené mince po zboží, vrácený náklad. Ves ho drží `CARAVANS.ledgerDays` (365 –
    technická mez paměti vsi, ne pravidlo). Karavana si zápis přečte ze souhrnu a pokryje jím
    všechny nevyúčtované díly téže vsi předané do dne odjezdu; vyúčtování po výjezdu se zahodí.
    Zanikne-li ves s kupcem na trhu (`merchantsLeave`), díl propadne.
13. **Převody:** karavana bez `purse` (vjela před změnou) dostane při prvním kroku `caravanPurse()`
    a prázdný náklad (`withPurse`, idempotentní). Stav vsi nepotřebuje převod (nová pole jsou
    volitelná). **Migrace DB žádná** – `merchant_caravan.body` i `village.digest` jsou jsonb;
    `VILLAGE_DIGEST_VERSION` se nezvyšuje (starší souhrn by jinak ztratil fakta karavan).
14. **Svíčky** (hides-honey.md – Spotřeba vosku): kostel s živým knězem 2 kg/rok, bazilika
    (`ChurchType` `basilica`) 4 kg, dvorec (`villageManorId`) 1 kg; kostel rovnoměrně po dnech roku,
    dvorec v měsících říjen–březen dvojnásobnou vahou proti dubnu–září (`CANDLES.winterWeight` 2 –
    „víc v zimě“). Napřed kostely, pak dvorec. Chybí-li dnes vosk na plnou spotřebu, je `missing`
    a zásoba vosku v panelu zboží červeně (vzor vína na přijímání); jiný trest ne. Postoj trhu
    nabízí vosk nad roční potřebu svíček.
15. **Kostra, krajina a tok karavan se nemění** – `caravanFlow`, `MERCHANTS.daysPerCell`, hodnota
    map ani zlaté otisky kostry a krajiny se plánu netýkají.

## Global Constraints

- Hexagon: doména a use-casy bez I/O; `packages/game` bez `Date.now()`, `new Date()` bez argumentu
  a `Math.random()` (hlídá ESLint). Herní logika jen v doméně / use-casech, ne v adaptéru.
- Determinismus vsi: dopočet po kouscích i s uložením JSON po každém dni = vcelku.
- Čísla pravidel jen v `rules*.ts` s odkazem na sekci návrhu (`CARAVANS`, `MERCHANTS`, `CANDLES`).
- Nové části stavu volitelné; chybí = chování před změnou, žádné NaN ani výjimka.
- Komentáře a dokumenty česky, identifikátory anglicky, explicitní návratové typy, žádné `any`;
  v češtině „–“ s mezerami, nikdy „—“.
- Rozhraní jako 0 A.D.: ikony s čísly, slova jen v `Tooltip`.
- Commity Conventional Commits česky, `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`;
  v pracovním stromě běží jiní agenti – stagovat jen soubory úlohy.
- Před commitem úlohy: `npm run typecheck`, `npm run lint`, `npm run test`, `npm run format:check`,
  `npm run check:docs`; u pravidel vsi a karavan i `npm run test:slow`; u adaptéru `npm run test:db`;
  u HUD `npm run test:e2e` (sériově – `docs/code/web-ui.md` – e2e).
- Do databází `bohemia` a `bohemia_play` nic nezapisovat; měření jen na kopii (úloha 6).
- Změna zlatého otisku jen vědomě: nový otisk z hlášky testu a do komentáře testu i commitu proč.

## Review Focus

1. **Pozdní vyúčtování** – ves spícího hráče zpracuje kupce až po dnech: karavana mezitím nesmí
   utratit mince, které jsou ve vsi, ani je započíst dvakrát; vyúčtování po výjezdu se zahodí
   (test v úloze 2b).
2. **Víc vsí na jedné mapě a opakovaný krok světa** – součet dílů mincí a nákladu ≤ to, co karavana
   má; opakovaný krok se stejným `ref` nic nezdvojí (testy v úlohách 2b a 3b).
3. **Stav z doby před změnou** – kupec na trhu bez `caravanCoins`, zápis schránky bez `trade`,
   karavana bez `purse`, souhrn bez `caravanLedger`: projde bez výjimky a chová se jako dřív
   (testy v úlohách 2a a 2b).
4. **Dopočet po kouscích** – ves s kupcem karavany a vyúčtováním dá po dnech s JSON totéž co vcelku
   (test v úloze 2a).
5. **Krajní hodnoty** – měšec 0, poslední zastávka (díl = celý zbytek), zboží bez ceny (zlato,
   mince), kusové zboží při dělení nákladu, kostel bez kněze, vosk 0 bez potřeby (testy v úlohách
   2b, 3b a 5a).

---

## Přehled úloh

| Úloha | Co                                                           | Mění otisky                                                         | Migrace   |
| ----- | ------------------------------------------------------------ | ------------------------------------------------------------------- | --------- |
| 1a    | Vlastní potřeba vsi v ceně dne                               | testy trhu (`market-*-years`); zlatá ves se měnit nemá              | –         |
| 1b    | Jídlo kupců jako ostatní zboží, bez `withCaravanFood`        | `caravan-food`, `market-caravans`, `caravans-years`                 | –         |
| 2a    | Kupec s dílem měšce ve vsi, vyúčtování, souhrn               | `market-caravans`, `market-*-years` s kupci karavan                 | – (jsonb) |
| 2b    | Měšec karavany ve světě, díl zastávky, mýto z měšce, adaptér | `step-caravans*`, `caravans-years`                                  | – (jsonb) |
| 3a    | Náklad a nosnost kupce ve vsi                                | `market-caravans`                                                   | –         |
| 3b    | Náklad karavany ve světě – dělení, nákupní ceny              | `step-caravans`, `caravans-years`                                   | –         |
| 4     | Otroci nesou a jedí                                          | `caravan-food`, `caravans-years`                                    | –         |
| 5a    | Svíčky – spotřeba vosku                                      | **zlatá ves** (`village-golden`, `-long`) a další otisky se `wares` | –         |
| 5b    | Svíčky v rozhraní                                            | – (HUD testy)                                                       | –         |
| 6     | Měření na kopii `bohemia_play`, dokumenty                    | –                                                                   | –         |

Otisky mění 8 úloh z 10, SQL migraci nepotřebuje žádná (kdyby se přesto ukázala nutná, další číslo
je `0062`, pustí ji koordinátor). Pořadí je závazné: 1a → 1b → 2a → 2b → 3a → 3b → 4 → 5a → 5b → 6
(5a/5b smí běžet souběžně s 2a–4, sahají jen do `wares/`, `market-stance.ts` – vosk – a HUD).

---

### Task 1a: Vlastní potřeba vsi v ceně dne

**Files:**

- Create: `packages/game/src/domain/village/trade/price-stance.ts`
- Modify: `packages/game/src/domain/village/trade/market.ts` (`priceTotals`, ≈ ř. 845–889)
- Test: `packages/game/src/domain/village/trade/__tests__/price-stance.test.ts`
- Docs: `docs/code/village-trade.md` – Trh – ceny a zápočet

**Interfaces:**

- Consumes: `marketStance(state, day, reserved)` (`market-stance.ts`), `villageGoodStock(state, good, day)` (`trade.ts`), `PEOPLE_GOODS`, `COIN_GOOD`, `GOLD_GOOD` (`goods.ts`).
- Produces: `hostPriceTotals(state: VillageState, day: number, stance: MarketStance): { offered: TradeGoods; wanted: TradeGoods }` – S a D hostitele pro cenu dne.

- [x] **Step 1: Write the failing tests** (`price-stance.test.ts`, ves z fixture trhu s obilím nad pojistkou, vínem a masem)

```ts
it('celá zásoba v nabídce, vlastní potřeba v poptávce', () => {
  const stance = marketStance(state, day);
  const { offered, wanted } = hostPriceTotals(state, day, stance);
  const grain = villageGoodStock(state, 'grain', day);
  expect(offered.grain).toBeCloseTo(grain);
  expect(wanted.grain).toBeCloseTo(grain - (stance.offer.grain ?? 0) + (stance.wants.grain ?? 0));
  expect(offered.meat).toBeCloseTo(wanted.meat ?? 0); // maso ves nenabízí – potřeba = zásoba
  expect(wanted.logs ?? 0).toBe(0); // klády celá hromada v nabídce
});
it('lidé, mince a zlato zůstávají na nabídce a seznamu', () => {
  const { offered, wanted } = hostPriceTotals(state, day, stance);
  expect(offered.men).toBe(stance.offer.men);
  expect(wanted.men).toBe(stance.wants.men);
  expect(offered.coins).toBeUndefined();
});
it('přebytek obilí zlevní cenu dne méně než dřív', () => {
  // tržní den s jednou výpravou bez obilí: P' = P × (1 + 0,1 × (D − S) ÷ (D + S)),
  // D = potřeba vsi, S = zásoba vsi (výprava obilí nenese ani neshání)
  marketDay(state, day);
  expect(state.market!.prices.grain).toBeCloseTo(
    p0 * (1 + (0.1 * (need - stock)) / (need + stock)),
  );
});
```

- [x] **Step 2: Run to verify failure** – `npm run test -w @bohemia/game -- src/domain/village/trade/__tests__/price-stance.test.ts` → FAIL (`hostPriceTotals` neexistuje).
- [x] **Step 3: Implement `hostPriceTotals`** – pro každé `TRADE_GOODS` kromě `PEOPLE_GOODS`, mincí a zlata: S = `villageGoodStock`, D = max(0, S − nabídka + seznam); ostatní z `stance`. V `priceTotals` nahradit `stance.offer` a `stance.wants` v `offered` a `wanted` (ne v `othersWant` a `sellable` – ty jsou o skutečném prodeji). Den jen s kupci dál omezuje cenu na `traded`.
- [x] **Step 4: Run tests** – nový test PASS; `npm run test -w @bohemia/game` – padlé testy trhu (`market-*-years`, `market-*.test.ts`) projít: mění se jen čísla cen, ne kdo co prodal; očekávání přepsat s komentářem „vlastní potřeba v ceně dne (markets.md – Kupecká karavana, bod 6)“. `npm run test:slow -w @bohemia/game` – zlatá ves se měnit nemá (nemá tržní dny s výpravami); změní-li se, zjistit proč, než se otisk přepíše.
- [x] **Step 5: Docs** – `docs/code/village-trade.md`, Trh – ceny: D a S hostitele z `hostPriceTotals`.
- [x] **Step 6: Commit** – `feat(game): cena dne počítá vlastní potřebu vsi u všeho zboží`

**Hotovo** (6. 12. 2026): `hostPriceTotals` v `trade/price-stance.ts` (S nejméně nabídka – proti šumu,
aby D − S = seznam − nabídka; prázdné položky se nezapisují), `priceTotals` bere `host` místo nabídky
a seznamu v `offered` a `wanted` – jen u zboží, se kterým ten den někdo obchoduje (`dealt`, návrh
Clauda: zboží, které ves jen má, by cenou nehnulo, jen by zapsalo výchozí cenu do zprávy o trhu).
Testy trhu: změnila se jen čísla cen (`market.test.ts`, `market-merchants.test.ts`,
`market-merchants-purse.test.ts`); `market-*-years` a zlaté otisky beze změny. Obilí s pojistkou 3 440 kg a 90 kg nabídky v den kupců: po 120 průjezdech ≈ 5 × výchozí cena
místo 32,9 × (rovnováha 33,3 × táž). `typecheck`, `lint`, `test`, `test:slow`, `format:check`,
`check:docs` prošly.

### Task 1b: Jídlo kupců jako ostatní zboží

**Files:**

- Modify: `packages/game/src/domain/village/trade/merchants.ts` (`caravanFoodPlan`, `caravanFoodStock`, `addMerchant`; smazat `withCaravanFood`)
- Modify: `packages/game/src/domain/village/trade/market.ts` (ř. ≈ 940 – `withCaravanFood` pryč)
- Test: `packages/game/src/domain/village/trade/__tests__/caravan-food.test.ts`, `market-caravans.test.ts`
- Docs: `docs/code/village-trade.md` – Cizí kupci ve vsi (jídlo na cestu); `docs/design/markets.md` se neupravuje (úloha 6)

**Interfaces:**

- Consumes: `hostPriceTotals` (1a), `priceOf`, `initialPrice` (`market-prices.ts`).
- Produces: `caravanFoodPlan(foodDays: number, stock: CaravanFoods, appleDays: number, prices?: MarketPrices): CaravanFoods`; `caravanFoodStock(state: VillageState, day: number, visitors: readonly MarketVisitor[]): CaravanFoods` – nabídka hostitele (`marketStance`), jablka jako dnes (jen s obilím nad pojistkou) a zboží výprav na trhu.

- [x] **Step 1: Write the failing tests**

```ts
it('drahé maso – energii, kterou za cenu nekoupí, plánuje v obilí', () => {
  const need = caravanFoodNeedKg(30);
  const plan = caravanFoodPlan(30, { meat: 1_000, grain: Infinity }, 0, {
    meat: 2 * initialPrice('meat'),
  });
  expect(plan.meat).toBeCloseTo(need / meatEnergy(1));
  expect(plan.grain).toBeCloseTo(need / 2);
});
it('za výchozí ceny plán jako dřív', () => {
  expect(caravanFoodPlan(30, stock, 10, undefined)).toEqual(caravanFoodPlan(30, stock, 10));
});
it('ves kupcům maso, sýr ani luštěniny nenabídne – koupí je jen od výpravy', () => {
  // ves s obilím nad pojistkou, 200 kg uzeného; kupec karavany, výprava s 30 kg masa
  marketDay(state, day);
  expect(merchant.bought.meat ?? 0).toBeLessThanOrEqual(30);
  expect(villageGoodStock(state, 'meat', day)).toBeCloseTo(200);
});
```

- [x] **Step 2: Run** – `npm run test -w @bohemia/game -- src/domain/village/trade/__tests__/caravan-food.test.ts` → FAIL.
- [x] **Step 3: Implement** – `caravanFoodPlan`: u každé potraviny `amount` jako dnes, energie se odečte × min(1, `initialPrice` ÷ `priceOf(prices)`) (obilí i jablka – jablka cenou obilí); `caravanFoodStock` bez zvláštního masa, sýra a luštěnin vsi, plus zboží výprav (`visitors` bez kupců); `addMerchant` předá `market.prices` a návštěvníky trhu. `withCaravanFood` a jeho volání v `marketDay` smazat; `sellCaravanApples` zůstává.
- [x] **Step 4: Run** – `npm run test -w @bohemia/game` a `npm run test:slow -w @bohemia/game` (`caravans-years` – nová čísla jídla zapsat s komentářem).
- [x] **Step 5: Docs** – village-trade.md: jídlo na cestu z nabídky trhu, náhrada podle ceny; `withCaravanFood` z mapy kódu pryč (`npm run check:docs`).
- [x] **Step 6: Commit** – `feat(game): kupci jedí podle cen trhu, ves jim zvlášť maso nenabízí`

**Hotovo** (6. 12. 2026): `caravanFoodPlan(…, prices?)` započte energii potraviny × min(1, P0 ÷ P)
(jablka cenou obilí), `caravanFoodStock(stav, den, návštěvníci)` = nabídka trhu vsi (víno, med),
zboží výprav na trhu a jablka s obilím nad pojistkou; `addMerchant` předá ceny a návštěvníky trhu.
**Otázka 1 bez odpovědi** (návrh Clauda – sloupec „Bez odpovědi“, rozhodnutí 2): maso, sýr
a luštěniny vsi kupcům nejdou – řídí je jediné pravidlo `CARAVANS.hostTripFoods` (prázdné); kdyby
Martin řekl „prodá“, stačí do něj vrátit `['meat', 'cheese', 'legumes']` (test „Otázka 1 – kdyby ves
prodala“ tu cestu hlídá). **Odchylka:** `withCaravanFood` nezaniklo úplně – přejmenované na
`withTripFood` dál přidává k nabídce obilí za jablka (jablka „jako dnes“; bez něj by ves
s malým přebytkem obilí jablka kupcům nedala navíc) a jídlo `hostTripFoods`. Ves s obilím nazbyt
a 200 kg uzeného: dřív kupec chtěl 197 kg masa, teď 118 kg obilí a uzené zůstane; výprava s 30 kg
masa za dvojnásobnou cenu: plán 30 kg masa + 109 kg obilí, koupí 15 kg masa. Otisky: zlatá ves
beze změny, `market-caravans` beze změny, `caravan-food` nové testy (staré „kupec chce uzené maso“
převrácené), `rules-merchants` (nové pole), `caravans-years` pevný otisk nemá – čísla v komentáři
testu (obilí prodané kupcům T 1 081 → 1 408 kg v roce 524, S 1 712 → 2 118 kg; mince na konci světa
658 → 626). `typecheck`, `lint`, `test`, `test:slow`, `format:check`, `check:docs` prošly.

**Odpověď na otázku 1** (Martin 7. 12. 2026: „To si musí vyhodnotit vesnice - vyžije i z obilí a kupci
mohou za maso nabídnout zajímavou cenu“): ves maso, sýr a luštěniny kupcům prodá, když jí to vyjde –
`CARAVANS.hostTripFoods` = `['meat', 'cheese', 'legumes']`.
**Podoba – návrh Clauda** (bez pevné minimální ceny a jiných mezí): (a) „vyžije i z obilí“ – ves nabídne
nejvýš tolik, kolik energie nahradí obilí nad pojistkou (`hostTripFoodOffer` v `merchants.ts`; pojistka
`grainSpareKg` jako u trhu a dávek), v pořadí maso → sýr → luštěniny, nejvýš zásobu a seznam kupců; obilí,
které je nahradí, z nabídky ubere (`withTripFood`); (b) paměť náhrady – tržní den zapíše energii prodaného
(`addTripFoodOwed` → `VillageState.tripFoodOwed`, `trade/trip-food-owed.ts`), ta ubývá rovnoměrně do konce
masa (uzené ves rozkládá do zkažení) a `grainSpareKg` ji od obilí nad pojistkou odečte – bez ní by ves
s 60 kg obilí nad pojistkou prodala 100 kg uzeného jedněm kupcům a týž den dalších 98 kg druhým;
(c) „zajímavá cena“ – cena dne: maso, sýr a luštěniny jsou dál celé vlastní potřebou vsi
(`hostPriceTotals` – D = zásoba + seznam kupců, nabídka se neodečte), takže co kupci chtějí, cenu zvedne,
tím víc, čím méně ho ves má, a dražší kupci koupí méně (`merchantDemand`) a energii navíc chtějí v obilí
(`caravanFoodPlan`). Příklad (sonda nad `caravanMerchantsArrive` a `marketDay`, kupci na 30 dní cesty
chtějí 118,4 kg energie): ves s 200 kg uzeného a 1 000 kg obilí nad pojistkou prodá prvním kupcům 197,3 kg
uzeného za 7 mincí (za tutéž energii v obilí by dali 2), obilí nad pojistkou 1 000 → 881 kg (sní ho místo
masa), cena masa × 1,033; druzí kupci koupí zbylé 2 kg a 117 kg obilí, cena × 1,067. Kupci na 10 dní
(66 kg uzeného): cena × 1,014 → 1,034 → 1,067, jak maso ubývá. Ves s 60 kg obilí nad pojistkou prodá 100 kg
uzeného (4 mince), druhým kupcům už nic; ves s obilím jen na pojistku maso nechá (kupci chtějí obilí
a nedostanou ho).
**Otisky:** zlatá ves (`village-golden`, `-long`), `market-*-years` a `market-caravans` beze změny;
`caravan-food` (testy otázky 1 převrácené, nové: nejvýš energie obilí nad pojistkou, paměť náhrady, cena
roste s ubýváním, dražší maso, po dnech = vcelku), `rules-merchants` (`hostTripFoods`); `caravans-years`
pevný otisk nemá – čísla v komentáři: obilí prodané kupcům T 1 881 → 1 767 kg (523), 1 408 → 1 141 kg
(524), S 1 998 → 1 913 a 2 118 → 1 837 kg; mince na konci T 517 → 535, S 97 → 112, svět 614 → 647;
příjezdy a mýta beze změny.

### Task 2a: Kupec s dílem měšce ve vsi a vyúčtování

**Files:**

- Modify: `packages/game/src/domain/village/core/inbox.ts` (tělo `merchants-arrive`, ř. 338 a 559)
- Modify: `packages/game/src/domain/village/types/types-market.ts` (`MarketVisitor`, nové `CaravanHandout`, `CaravanLedgerEntry`), typ stavu vsi (`caravanLedger`)
- Modify: `packages/game/src/domain/village/trade/merchants.ts` (`caravanMerchantsArrive`, `addMerchant`, `merchantWants` přes nové `caravanDemand`)
- Create: `packages/game/src/domain/village/trade/caravan-demand.ts`
- Modify: `packages/game/src/domain/village/trade/market.ts` (`coinPhase` ř. 674, platby kupci a od kupce, `departVisitors`)
- Modify: `packages/game/src/domain/village/core/digest.ts` (`VillageDigest.caravanLedger`)
- Modify: `packages/game/src/domain/village/rules/rules-merchants.ts` (`CARAVANS.ledgerDays: 365`)
- Test: `packages/game/src/domain/village/trade/__tests__/caravan-demand.test.ts`, `market-caravans.test.ts`, `core/__tests__/digest*.test.ts`
- Docs: `docs/code/village-trade.md` – Cizí kupci ve vsi (měšec, vyúčtování)

**Interfaces:**

- Consumes: `coinPriceOf(prices, level, good)`, `initialPrice`, `MERCHANTS.wants`.
- Produces:
  - `interface CaravanHandout { coins: number }` (3a přidá `cargo?`, `costs?`, `capacityKg?`; 4 přidá `eaters?`); tělo schránky `{ kind: 'merchants-arrive'; key; foodDays; plague?; trade?: CaravanHandout }` – `trade` chybí = kupec s měšcem bez dna.
  - `MarketVisitor.caravanCoins?: number` (díl při příjezdu), `MarketVisitor.paid?: TradeGoods` (mince zaplacené po zboží); `goods.coins` kupce karavany = mince v ruce.
  - `interface CaravanLedgerEntry { key: string; day: number; coins: number; bought: TradeGoods; paid: TradeGoods; cargo: TradeGoods }`; `VillageState.caravanLedger?: CaravanLedgerEntry[]`; `VillageDigest.caravanLedger?: CaravanLedgerEntry[]`.
  - `caravanBudget(visitor: MarketVisitor): TradeGoods` – mince na zboží ze seznamu: `caravanCoins` × váha − `paid`, nejvýš mince v ruce.
  - `caravanDemand(visitor: MarketVisitor, prices: MarketPrices | undefined, level: number): TradeGoods` – jídlo a seno jako `merchantDemand`, zboží ze seznamu rozpočet ÷ `coinPriceOf`.
  - `caravanMerchantsArrive(state, day, key, foodDays, plague = false, trade?: CaravanHandout): ChronicleEvent[]`.

- [x] **Step 1: Write the failing tests**

```ts
const listValue = TRADE_GOODS.reduce((s, g) => s + (MERCHANTS.wants[g] ?? 0) * initialPrice(g), 0);
it('rozpočet dílu mezi zboží váhou seznam × výchozí cena', () => {
  expect(caravanBudget(visitor({ caravanCoins: 100 })).honey)
    .toBeCloseTo((100 * MERCHANTS.wants.honey * initialPrice('honey')) / listValue);
});
it('za dvojnásobnou cenu polovinu', () => {
  const v = visitor({ caravanCoins: 100 });
  expect(caravanDemand(v, { honey: 2 * initialPrice('honey') }, 1).honey)
    .toBeCloseTo(caravanDemand(v, undefined, 1).honey! / 2);
});
it('kupec karavany nezaplatí víc, než má, a při odjezdu zapíše vyúčtování', () => {
  // `arrive` z market-caravans.test.ts rozšířený o `trade`; tržní den a odjezd
  const next = advanceVillage(host(1_000, DAY), DAY + 1, null, null, [arrive(DAY, KEY, 10, { coins: 5 })]);
  const [entry] = next.caravanLedger!;
  expect(entry).toMatchObject({ key: KEY });
  expect(entry.coins).toBeGreaterThanOrEqual(0);
  expect(entry.coins + coinsPaid(entry.paid)).toBeCloseTo(5); // Σ paid; bez prodeje zbroje
});
it('zápis bez `trade` – kupec s měšcem bez dna jako dřív', ...);
it('díl pro klíč, který na trhu už stojí, se přičte k němu', ...);
it('vyúčtování starší než CARAVANS.ledgerDays ves zapomene', ...);
it('ves s kupcem karavany po dnech s JSON = vcelku', ...); // vzor market-caravans
it('souhrn nese caravanLedger stavu', () => {
  expect(villageDigest(state).caravanLedger).toEqual(state.caravanLedger);
});
```

- [x] **Step 2: Run** – `npm run test -w @bohemia/game -- src/domain/village/trade/__tests__/caravan-demand.test.ts` → FAIL.
- [x] **Step 3: Implement** – kupec karavany (`caravanCoins` je) dostane `goods.coins` = díl; `merchantWants` pro něj volá `caravanDemand`; `coinPhase` mu dá skutečné mince místo `Infinity` (jen kupci bez `caravanCoins` dál `Infinity`); platba kupce mince v ruce sníží a zapíše do `paid`, platba kupci (zbroj, víno) je přičte. `departVisitors` za odcházejícího kupce karavany přidá `CaravanLedgerEntry` (den odjezdu, mince v ruce, `bought`, `paid`, `cargo: {}`) a smaže zápisy starší než `CARAVANS.ledgerDays`; koupení otroci jsou v `bought.slaves`. `villageDigest` přenese `caravanLedger` (pole volitelné, verze souhrnu beze změny).
- [x] **Step 4: Run** – nové testy PASS; `npm run test -w @bohemia/game`, `npm run test:slow -w @bohemia/game` (zlatá ves beze změny – kupce nemá).
- [x] **Step 5: Docs** – village-trade.md: díl měšce, `caravanDemand`, vyúčtování; zmínit, že kupec bez `caravanCoins` platí z měšce bez dna.
- [x] **Step 6: Commit** – `feat(game): kupec karavany platí z dílu měšce a při odjezdu zapíše vyúčtování`

**Hotovo** (7. 12. 2026): `trade/caravan-demand.ts` – `caravanBudget(visitor, reserve = 0)`,
`caravanDemand`, `caravanPayments` (platba dvojice kupec → prodávající rozdělená mezi zboží poměrem
množství × cena, i s mincí nahoru) a `addPaid`; `caravanMerchantsArrive(…, trade?)` dá díl do ruky
(`handOut` – `caravanCoins` a `goods.coins`, kupci se stejným klíčem na trhu se přičte); `merchantWants`
(i v ceně dne – `priceTotals` dostal hladinu) volá pro kupce s dílem `caravanDemand`; `coinPhase` mu dá
mince v ruce, `payCoins` je ubere a utržené za zbroj a víno přidá; `departVisitors` → `settleCaravans`
zapíše `CaravanLedgerEntry` do `VillageState.caravanLedger` a zapomene zápisy starší než
`CARAVANS.ledgerDays`; `villageDigest` nese `caravanLedger`. **Návrhy Clauda** (do markets.md v úloze 6):
(a) „napřed jídlo“ – z dílu odejde zaplacené za jídlo mimo seznam (obilí, luštěniny, maso, sýr, seno)
a dnešní jídlo za cenu dne (`reserve`), teprve zbytek se dělí váhou; co kupec ze zboží koupí, připadne
napřed na jídlo (zbytek jídla = seznam kupce nad `MERCHANTS.wants`); (b) víno a med na cestu platí
z dílu vína a medu – chce jich aspoň tolik, kolik na cestu potřebuje; (c) co kupec koupí v zápočtech
(zbrojí nebo vínem), zaplatí zbožím – hodnota za cenu dne v mincích jde do `paid` (`caravanBarter`),
jinak by mincovní fáze díl zboží utratila podruhé; vyúčtování `paid` je tedy „zaplaceno mincemi nebo
zbožím“; (d) díl pro klíč, který na trhu stojí, se přičte i kupci s měšcem bez dna (stane se kupcem
s dílem – mince karavany se vrátí vyúčtováním). Ves s 50 kg medu a 5 kg vosku, kupec karavany
s 10 dny cesty: dřív (měšec bez dna) koupí med i vosk celé a obilí na cestu, dá 6 mincí, cena medu za
den × 1,031; teď s dílem 336 mincí (měšec 3 360 ÷ 10 zastávek) koupí totéž za 6 mincí, 330 vrátí
vyúčtováním a med zdraží jen × 1,015 (díl chce ≈ 70 kg medu místo 100); s dílem 50 mincí koupí ≈ 10 kg
medu a 2,5 kg vosku (2 mince) a cena stojí. **Otisky:** zlatá ves, `market-*-years` a dosavadní
`market-caravans` beze změny – zápis `trade` zatím nikdo nepíše (svět karavan ho dostane v úloze 2b),
kupci jsou dál s měšcem bez dna; nové testy `caravan-demand.test.ts`, `market-caravans.test.ts`
(kupec karavany s dílem měšce), `digest.test.ts`, `rules-merchants` (nové pole `ledgerDays`).
`typecheck`, `lint`, `test`, `test:slow`, `format:check`, `check:docs` prošly.

### Task 2b: Měšec karavany ve světě

**Files:**

- Create: `packages/game/src/domain/village/trade/caravan-purse.ts` (`caravanPurse`)
- Modify: `packages/game/src/domain/village/rules/rules-merchants.ts` (`CARAVANS.carts: 4`, `CARAVANS.loadKg`)
- Create: `packages/game/src/application/caravan-trade.ts` (čisté pomocníky karavany)
- Modify: `packages/game/src/application/caravans.ts` (`MerchantCaravan`, `CaravanMapVillage.ledger`)
- Modify: `packages/game/src/application/step-caravans.ts` (`depart`, `stop`, `atToll`, nový `stopsAhead`, vyúčtování na začátku dne karavany)
- Modify: `packages/db/src/adapters/caravan-repository.ts` (`maps`, `mapsOn` – `digest->'caravanLedger'`)
- Modify: `packages/game/src/application/__tests__/in-memory-caravans.ts` (ledger ze souhrnů vsí)
- Test: `packages/game/src/domain/village/trade/__tests__/caravan-purse.test.ts`, `application/__tests__/caravan-trade.test.ts`, `step-caravans.test.ts`, `packages/db/src/adapters/__tests__/caravan-repository*.test.ts`
- Docs: `docs/code/village-trade.md` – Karavany kupců – svět; `docs/code/world.md` (souhrn nese vyúčtování)

**Interfaces:**

- Consumes: `CaravanHandout`, `CaravanLedgerEntry`, `caravanMerchantsArrive(..., trade)` (2a).
- Produces:
  - `caravanPurse(): number` = 3 360 při dnešních číslech.
  - `MerchantCaravan.purse?: number`, `.cargo?: TradeGoods`, `.costs?: TradeGoods`, `.handed?: CaravanHanded[]`; `interface CaravanHanded { villageId: string; day: number; coins: number; cargo?: TradeGoods }`.
  - `CaravanMapVillage.ledger?: readonly CaravanLedgerEntry[]`.
  - `withPurse(c: MerchantCaravan): void` – chybí `purse` → `caravanPurse()`, `cargo` `{}`.
  - `settleHanded(c: MerchantCaravan, ledgerOf: (villageId: string) => readonly CaravanLedgerEntry[] | undefined): void` – pokryje nevyúčtované díly vsi zápisem téhož klíče s `day` ≥ den předání (nejstarší takový), mince do `purse`, `bought` a `cargo` do `cargo`.
  - `stopShare(purse: number, stopsAhead: number): number` = ⌊purse ÷ max(1, stopsAhead)⌋.

- [x] **Step 1: Write the failing tests**

```ts
it('měšec = plný náklad zbožím seznamu za výchozí ceny', () => {
  expect(CARAVANS.loadKg).toBe(3_400);
  expect(caravanPurse()).toBe(3_360);
});
it('dvě vsi na mapě, 10 zastávek – díly 336 a 336', () => {
  // karavana s purse 3 360 vjede na mapu se dvěma vsemi, před sebou 10 zastávek
  expect(posts.map((p) => p.body.trade?.coins)).toEqual([336, 336]);
  expect(caravan.purse).toBe(2_688);
});
it('vyúčtování vrátí mince a zboží jednou', () => {
  settleHanded(c, () => [{ key: c.key, day: 600, coins: 300, bought: { honey: 20 }, paid: { honey: 36 }, cargo: {} }]);
  expect(c.purse).toBe(before + 300);
  expect(c.cargo!.honey).toBe(20);
  settleHanded(c, sameLedger);
  expect(c.purse).toBe(before + 300);
});
it('ves bez vyúčtování (spí) – díl se nepočítá do mincí v ruce, další díl z menšího měšce', ...);
it('poslední zastávka dostane celý zbytek, měšec 0 nic nepošle a nedělí nulou', ...);
it('karavana bez purse dostane při prvním kroku caravanPurse()', ...);
it('mýto 15, měšec 5 – karavana se otočí; bez objížďky zaplatí 5', ...);
it('opakovaný krok téhož dne nic nezdvojí (ref)', ...);
```

- [x] **Step 2: Run** – `npm run test -w @bohemia/game -- src/application/__tests__/caravan-trade.test.ts` → FAIL.
- [x] **Step 3: Implement** – `CARAVANS.loadKg` = `CARAVANS.carts × CARTS.loadKg['four-wheel'] + CARAVANS.people × TRADE.porterKg` s komentářem (markets.md – Kupecká karavana, bod 2; rozhodnutí 4). `depart` nové karavaně dá `caravanPurse()`; na začátku zpracování karavany v kroku `withPurse` a `settleHanded` z `this.maps`; `stop()` za každou ves s tržním dnem díl `stopShare(c.purse, stopsAhead)` → `trade.coins`, `purse −=`, `handed.push`; `stopsAhead` jako `foodDays` (vsi `tradesAt` od této mapy po výstup, nejvýš plán). `atToll`: `purse < toll` → otočení (`decideAtToll` s mýtem `Infinity`), bez objížďky zaplatí `min(toll, purse)`; zaplacené odečte. Při odchodu karavany ze světa nic nezapisovat (mince a náklad odjedou). Adaptér: `ledger` z `digest->'caravanLedger'` jen pro souhrn platné verze (`isCurrentDigest`), neplatné pole → bez vyúčtování.
- [x] **Step 4: Run** – `npm run test -w @bohemia/game`, `npm run test:slow -w @bohemia/game` (`caravans-years`: nová čísla mýta a nákupů zapsat s komentářem), `npm run test:db` (adaptér vrací `ledger`).
- [x] **Step 5: Docs** – village-trade.md (Karavany kupců – svět: měšec, díl, vyúčtování, mýto z měšce), world.md (souhrn vsi – `caravanLedger`).
- [x] **Step 6: Commit** – `feat(game): karavana veze omezený měšec a dělí ho na zastávky`

**Hotovo** (7. 12. 2026): `CARAVANS.carts` 4 a `loadKg` 3 400, `trade/caravan-purse.ts` – `caravanPurse()`
= 3 360; `application/caravan-trade.ts` – `withPurse`, `stopShare`, `settleHanded`, `tollShares`;
`MerchantCaravan.purse`, `cargo`, `costs` (jen typ – Úloha 3b), `handed`, `settled`;
`CaravanMapVillage.ledger` (adaptér ze souhrnu platné verze, jen zápisy platného tvaru). `depart` dá
`caravanPurse()`, `stepCaravans` na začátku kroku `withPurse` a `settleHanded` z faktů map, `stop` dá
každé vsi s tržním dnem díl `stopShare(měšec, vsi mapy s tržním dnem + stopsAfter)` do `trade.coins`
a `handed`, `atToll` platí z měšce. **Návrhy Clauda** (do markets.md v úloze 6): (a) vyúčtování
pokrývá díly na začátku kroku (fakta z okamžiku kroku); `MerchantCaravan.settled` (den posledního
použitého zápisu po vsích) brání, aby týž zápis pokryl díl předaný týž den, který ves zpracuje pozdě
(jinak by se mince započetly dvakrát – Review Focus 1); (b) prázdný měšec – kupci přijedou s dílem 0
(prodají zbroj a víno, utržené se vrátí vyúčtováním), díl se zapíše i tak; (c) nemůže-li se karavana
otočit a nemá na mýto, zaplatí hlídkám v pořadí cesty, hlídka bez mince zápis `toll-paid` nedostane;
(d) testy trhu s kupci z karavan (`market-merchants-years`, `-slaves-years`, `-gold-years` přes
`caravanMerchantEvents`) dostávají zápisy bez dílu – hlídají dál kupce s měšcem bez dna (jejich
invarianty „kupci mince nedrží“); kupce s dílem hlídají `market-caravans` a `caravans-years`;
(e) `stopsAfter` počítá součty zastávek od každé mapy plánu jednou na plán a stav paměti moru (počítání
po mapách při každé zastávce zpomalilo test „každá mapa zastávkou“ 2,4 → 6,9 s). ~~**Otevřené (pro
Martina):** po poslední zastávce má karavana v ruce 0 – mýto za ní zaplatí až z vyúčtování (den po
odjezdu kupců), do té doby se před mýtem otočí; kdyby to vadilo, díl by mohl nechat stranou mýta, která
kupci na zbytku cesty znají (nové pravidlo – jen na pokyn).~~ **Opraveno 7. 12. 2026** (Martin 7. 12.
2026: „tohle je hrozná píčovina“): díl zastávky je jen mez útraty kupců, mince zůstávají v měšci
zavázané (`handed`); mýto rozhoduje a platí z celého měšce (`wholePurse` = ruka + zavázané díly),
sáhne-li na zavázané mince, je ruka v dluhu a další díly jsou 0, dokud dluh nesplatí vyúčtování
(markets.md – bod 7, otázka 4). Příklad: měšec 3 360, mapa se dvěma
vsemi a hlídkou za 15 mincí, 10 zastávek před karavanou: mýto 15 (měšec 3 345), díly 334 a 334 (měšec
2 677); ves s 50 kg medu a 5 kg vosku utratí z dílu ≈ 6 mincí – vyúčtování vrátí ≈ 328 + 328 a 100 kg
medu a 10 kg vosku do nákladu. Dřív měšec bez dna – mince za zboží i mýto vznikaly z ničeho.
**Otisky:** zlatá ves (`village-golden`, `-long`) beze změny; `step-caravans` (nové testy měšce,
zápisy nesou `trade`), `step-caravans-plague` (klíče zápisu i s `trade`), `rules-merchants` (nová pole),
`caravans-years` (pevný otisk nemá; nové kontroly – díl v každém zápisu, mince světa = díly − vyúčtování

- mýto, svět se vsemi = bez nich až na díly; čísla v komentáři: T dostala za 2 roky díly 73 551 mincí,
  vráceno 73 463, S 85 415 / 85 312; obilí T (523) 1 879 → 1 880 kg, mince na konci T 522 → 523, mýta
  a příjezdy beze změny); `market-*-years` beze změny (bez dílu).

### Task 3a: Náklad a nosnost kupce ve vsi

**Files:**

- Modify: `packages/game/src/domain/village/types/types-market.ts` (`CaravanHandout.cargo?`, `.costs?`, `.capacityKg?`; `MarketVisitor.cargo?`, `.costs?`, `.capacityKg?`)
- Modify: `packages/game/src/domain/village/trade/merchants.ts` (`addMerchant` – náklad do nabídky, nebo držet), `trade/caravan-demand.ts` (nosnost a pořadí podle ceny na kg), `trade/market.ts` (`departVisitors` – `cargo` do vyúčtování)
- Test: `packages/game/src/domain/village/trade/__tests__/caravan-demand.test.ts`, `market-caravans.test.ts`
- Docs: `docs/code/village-trade.md` – Cizí kupci ve vsi (náklad, nosnost)

**Interfaces:**

- Consumes: 2a (`CaravanHandout`, `caravanDemand`, `CaravanLedgerEntry.cargo`).
- Produces: `CaravanHandout { coins; cargo?: TradeGoods; costs?: TradeGoods; capacityKg?: number }`; kupec nabídne zboží nákladu, jehož `coinPriceOf` při příjezdu > `costs[g]`, zbytek drží v `MarketVisitor.cargo`; `caravanDemand` krátí zboží s `carryKg` > 0 dílem nosnosti v pořadí cena dne ÷ `carryKg` sestupně; vyúčtování `cargo` = držený + neprodaný náklad.

- [x] **Step 1: Write the failing tests**

```ts
it('víno koupené levně prodá ve vsi, kde je dráž', () => {
  // ves s kostelem a knězem bez vína, cena vína 1,5 × P0; náklad 200 l za P0
  const trade = { coins: 0, cargo: { wine: 200 }, costs: { wine: initialPrice('wine') } };
  const next = advanceVillage(churchHost, DAY + 1, null, null, [arrive(DAY, KEY, 10, trade)]);
  const [entry] = next.caravanLedger!;
  expect(entry.cargo.wine).toBeLessThan(200);
  expect(entry.coins).toBeGreaterThan(0);
});
it('pod nákupní cenou náklad nenabídne a vrátí ho celý', ...); // costs = 2 × P0
it('malá nosnost – napřed vosk (30 kg obilí/kg), pak med', () => {
  const d = caravanDemand(visitor({ caravanCoins: 1_000, capacityKg: 10 }), prices, 1);
  expect(d.wax).toBeCloseTo(10);
  expect(d.honey ?? 0).toBe(0);
});
it('zlato nosnost neubírá', ...);
```

- [x] **Step 2: Run** → FAIL. **Step 3: Implement** podle Interfaces (dovoz `MERCHANTS.goods` beze změny, do nosnosti se nepočítá). **Step 4: Run** `npm run test -w @bohemia/game`, `npm run test:slow -w @bohemia/game`.
- [x] **Step 5: Docs** – village-trade.md. **Step 6: Commit** – `feat(game): kupec přeprodává náklad, kde je dráž, a nakládá do nosnosti`

**Hotovo** (7. 12. 2026): `CaravanHandout.cargo`, `costs`, `capacityKg`; `handOut` (`merchants.ts`) dá
náklad, jehož cena dne v mincích při příjezdu je vyšší než nákupní (`costs` chybí = 0), na prodej do
`goods` (`MarketVisitor.cargoForSale`, i v paměti příjezdů a kronice `merchants-arrived`), ostatní drží
(`MarketVisitor.cargo`); kupci, který s klíčem stojí, se náklad i nosnost přičtou. `caravanDemand`
→ `withinCapacity` krátí náklad zboží ze seznamu, které něco váží, dílem nosnosti (`capacityKg` −
`loadedKg`) v pořadí cena dne ÷ `carryKg`; `loadBought` (volá `settleTrades`) přičte do
`MarketVisitor.loadedKg` koupené nad jídlo na cestu; `departVisitors` → `unsoldCargo` – vyúčtování
`cargo` = držený + neprodaný z nabídnutého. **Odchylky:** `MarketVisitor.costs` se neukládá –
nákupní ceny potřebuje jen rozhodnutí při příjezdu (`handOut`), druhý díl téhož klíče nese vlastní;
nová pole kupce `cargoForSale` (kolik nákladu dal na prodej – bez něj nejde u vína odlišit náklad od
dovozu) a `loadedKg` (naloženo za pobyt – jinak nejde u vína a medu odlišit náklad od jídla na cestu,
které nosnost neubírá); `merchantWants` dostal `supply` (`merchantSupply` – hostitel a výpravy, jako
v ceně dne). **Návrhy Clauda** (do markets.md v úloze 6): (a) prodané zboží připadne napřed na
náklad, dovoz `MERCHANTS.goods` až po něm – za náklad karavana zaplatila, dovoz s odjezdem zanikne;
(b) náklad bez nákupní ceny nabídne vždy, zlato (pevná cena – nikdy dráž), lidi, dobytek, koně a vozy
drží vždy; „dráž“ = cena dne v mincích ostře vyšší (za výchozí cenu koupené víno ve vsi s výchozí cenou
nenabídne); (c) z volna nosnosti ubere zboží jen to, co je na trhu ke koupi – 5 kg vosku na trhu
nezablokuje nosnost 10 kg, zbytek dostane med (poptávka vosku do nosnosti zůstane – cena dne);
(d) co kupec koupí, připadne napřed na jídlo na cestu (jako u mincí – 2a návrh a), do nosnosti jde
jen zbytek; (e) prodej nákladu nosnost zastávky nezvětší – uvolněné kg dostanou další zastávky (díl
z volné nosnosti karavany, úloha 3b). Příklad: kostel s knězem bez vína, 50 mincí, kupec se 200 l vína
koupenými za výchozí cenu – cena vína ve vsi výchozí: víno nenabídne, ves koupí na přijímání 180 l
dovozu za 1 minci, vyúčtování vrátí 1 minci a 200 l; cena 1,5 × výchozí: nabídne 200 l, ves koupí
120 l (celá mince) z nákladu, vyúčtování vrátí 1 minci a 80 l, cena vína za den × 0,948. Ves s 50 kg
medu a 5 kg vosku, díl 336 mincí a nosnost 10 kg: 5 kg vosku, 5 kg medu do nákladu (a 0,1 kg medu na
cestu) a obilí na cestu za 3 mince; s nosností 3 kg jen 3 kg vosku. **Pro úlohu 3b:** `settleHanded`
dnes přičte do nákladu karavany celé `bought` vyúčtování – i obilí, seno a víno a med na cestu,
které kupci snědí; s nabízením nákladu (3a) by je karavana v další vsi prodávala. Vyúčtování by mělo
nést jen naložené (`loadBought`) – nebo `settleHanded` brát jen zboží seznamu, které něco váží, a
zlato a otroky. **Otisky:** žádný se nezměnil – zlatá ves (`village-golden`, `-long`), `market-*-years`,
`caravans-years` i dosavadní `market-caravans` beze změny: svět karavan zatím náklad ani nosnost
nepředává (úloha 3b), zápis bez nich je kupec jako po 2b (nosnost neomezená, bez nákladu); nové testy
`caravan-demand.test.ts` (nosnost kupce karavany) a `market-caravans.test.ts` (náklad a nosnost kupce
karavany). `typecheck`, `lint`, `test`, `test:slow`, `format:check`, `check:docs` prošly (v zatíženém
stroji timeouty nesouvisejících testů – `steep-relief`, pásma prémiových krajin, `steward-slow` –
prošly samostatně).

### Task 3b: Náklad karavany ve světě

**Files:**

- Modify: `packages/game/src/application/caravan-trade.ts`, `step-caravans.ts` (`stop` – dělení nákladu a nosnosti), `settleHanded` (nákupní ceny)
- Test: `packages/game/src/application/__tests__/caravan-trade.test.ts`, `step-caravans.test.ts`
- Docs: `docs/code/village-trade.md` – Karavany kupců – svět

**Interfaces:**

- Consumes: 2b, 3a.
- Produces:
  - `caravanLoadKg(c: MerchantCaravan): number` = `CARAVANS.loadKg` (úloha 4 přičte otroky).
  - `freeLoadKg(c: MerchantCaravan): number` = `caravanLoadKg` − váha `cargo` a nevyúčtovaného `handed[].cargo` (`TRADE_GOOD_VALUES[g].carryKg`).
  - `splitCargo(cargo: TradeGoods, villages: number): TradeGoods[]` – rovným dílem, `PIECE_GOODS` po celých kusech, zbytek první vsi; otroci se nepředávají.
  - `settleHanded` navíc `costs[g]` = (costs × v nákladu + `paid[g]`) ÷ (v nákladu + `bought[g]`).

- [x] **Step 1: Write the failing tests**

```ts
it('náklad mezi dvě vsi mapy', () => {
  expect(splitCargo({ wine: 301, furs: 5, slaves: 3 }, 2)).toEqual([{ wine: 150.5, furs: 3 }, { wine: 150.5, furs: 2 }]);
});
it('díl nosnosti = volná nosnost ÷ zastávky', () => {
  // cargo 400 kg medu, nic předané, 10 zastávek
  expect(post.body.trade?.capacityKg).toBeCloseTo((3_400 - 400) / 10);
});
it('nákupní cena se průměruje s nákladem', () => {
  // v nákladu 20 kg medu po 0,1, vyúčtování koupilo 10 kg za 2 mince
  expect(c.costs!.honey).toBeCloseTo((20 * 0.1 + 2) / 30);
});
it('součet předaného nákladu ani mincí nepřesáhne, co karavana měla', ...);
```

- [x] **Step 2–4:** Run → FAIL, implement, `npm run test -w @bohemia/game`, `npm run test:slow -w @bohemia/game`.
- [x] **Step 5:** Náklad do panelu karavany (markets.md – Dálkové karavany, Panel karavany): náklad
      karavany v `TravellerOnCell` (`travellersOnCell`) a ikony zboží s čísly v `caravanPanel`
      (`apps/web/lib/caravan-panel.ts` – dnes kupci `goods: []`).
- [x] **Step 6–7:** Docs, commit `feat(game): karavana veze náklad mezi zastávkami a pamatuje si nákupní ceny`

**Hotovo** (7. 12. 2026): `application/caravan-trade.ts` – `caravanLoadKg`, `freeLoadKg`, `splitCargo`,
`handOutCargo`, `settleHanded` s nákupními cenami (`addLoaded`); `stop` (`step-caravans.ts`) dá každé
vsi s tržním dnem díl nosnosti `freeLoadKg ÷ zastávky před karavanou` a náklad rozdělený mezi vsi mapy
s nákupními cenami (`trade: { coins, cargo, costs, capacityKg }`, `CaravanHanded.cargo`, `capacityKg`);
`CaravanOnCell.cargo` → `TravellerOnCell.cargo` → ikony zboží v panelu karavany (`caravanPanel`),
e2e `caravan-panel.spec.ts` s nákladem. **Nález z 3a vyřešen** (návrh Clauda – jednodušší cesta):
vyúčtování nese naložené zvlášť – `MarketVisitor.loadedKg` nahradilo `loaded` (zboží seznamu nad jídlo
na cestu po zboží, i zlato a otroci; nosnost z něj počítá váhu), `CaravanLedgerEntry.loaded`, adaptér
ho čte ze souhrnu; `settleHanded` dá do nákladu jen `loaded` a vrácený náklad – obilí, seno, maso
a víno a med na příděl ne. **Odchylky:** `caravanLoadKg()` bez parametru (parametr karavany dostane
s otroky úloha 4 – ESLint nepouštěl nepoužitý); `CaravanHanded.capacityKg` navíc; `isSellableCargo`
z `merchants.ts` exportovaný; adaptér `caravan-repository.ts` (`loaded`) a jeho `test:db`.
**Návrhy Clauda** (do markets.md v úloze 6): (a) do nákladu jen naložené (`loaded`), zápis bez něj
(z doby před 3b) – zboží seznamu z `bought`; náklad z té doby `withPurse` jednou zúží na zboží
seznamu (karavany dev světa vezly i obilí na cestu); `loaded` počítá každý kupec s dílem měšce, i bez
dílu nosnosti; (b) díl nosnosti vsi, která ještě nevyúčtovala, zůstává zabraný jako mince (`freeLoadKg`
odečte předaný náklad i předané díly nosnosti) – součet dílů a nákladu nikdy nepřesáhne nosnost;
(c) `splitCargo` předá jen zboží, které kupec smí nabídnout (`isSellableCargo`) – otroci i zlato zůstanou
karavaně (zlato má pevnou cenu, kupec by ho stejně držel a vrátil); (d) nákupní cena = průměr dosavadní
ceny (náklad v ruce i u vsí, které nevyúčtovaly) a zaplaceného za naložené – zaplacené po zboží se dělí
naložené ÷ koupené (zbytek je jídlo na cestu); vrácený náklad cenu nemění; (e) panel ukazuje náklad
v ruce karavany – co na zastávce drží kupci ve vsi, se v panelu objeví po vyúčtování; měšec panel
neukazuje (panel podle schváleného návrhu – návrh Clauda).
Příklad (sonda nad `advanceVillage` a `settleHanded`): měšec 3 360, 10 zastávek, první mapa se dvěma
vsemi – díly 336 mincí a 340 kg. Ves A (50 kg medu, 5 kg vosku) prodá kupcům med a vosk celé a obilí
na cestu: naloženo 49,9 kg medu (0,1 kg na cestu) a 5 kg vosku, zaplaceno 5,5 mince, vráceno 330.
Ves B (150 kg medu, 10 kožešin) – díl chce ≈ 70 kg medu: naloženo 70 kg medu a 1 kožešina, vráceno 330.
Po vyúčtování měšec 3 348, náklad 119,9 kg medu, 5 kg vosku, 1 kožešina; nákupní cena medu
0,0755 mince/kg (výchozí 0,0667 – kupci ho v obou vsích zdražili; obilí na cestu 39 kg z každé vsi
do nákladu nejde); volná nosnost 3 274 kg → díl 409 kg na každou z 8 dalších zastávek. Další mapa se
dvěma vsemi: každá dostane 59,95 kg medu a 2,5 kg vosku, kožešinu první ves; med nabídnou jen ve vsi,
kde je cena dne vyšší než 0,0755 mince/kg (≈ 1,13 × výchozí), jinak ho kupci drží a vrátí. Panel
karavany cestou: lidé 8, vozy, voli, cíl a ikony med 120, vosk 5, kožešiny 1 (měšec ne).
**Otisky:** zlatá ves (`village-golden`, `-long`) beze změny; `step-caravans` (díly v `handed` nesou
`capacityKg`, vyúčtovaný med jde do další vsi – `cargo` karavany prázdné, `handed[].cargo` a zápis
`trade` s `cargo`, `costs`, `capacityKg`; nové testy nákladu a dílu nosnosti, součet dílů nosnosti
≤ nosnost), `caravan-demand` a `market-caravans` (`loaded` místo `loadedKg`, vyúčtování bez jídla na
cestu), `caravans-years` – čísla výpisu proti témuž HEAD bez úlohy beze změny (příjezdy T 29 / S 37,
mýta, obilí, mince na konci T 520 / S 104 / svět 624); porovnání „svět se vsemi = bez nich“ nově
vynechá i `costs`. `typecheck`, `lint`, `test`, `test:slow`, `test:db` (adaptér karavan), e2e `caravan-panel.spec.ts`,
`format:check`, `check:docs` prošly.

### Task 4: Otroci karavany nesou a jedí

**Files:**

- Modify: `packages/game/src/domain/village/rules/rules-merchants.ts` (`CARAVANS.slaveCarryKg: TRADE.porterKg`)
- Modify: `packages/game/src/application/caravan-trade.ts` (`caravanLoadKg`), `step-caravans.ts` (`trade.eaters`)
- Modify: `packages/game/src/domain/village/types/types-market.ts` (`CaravanHandout.eaters?`, `MarketVisitor.eaters?`), `trade/merchants.ts` (`caravanFoodNeedKg`, `caravanFoodPlan`)
- Test: `caravan-food.test.ts`, `caravan-trade.test.ts`
- Docs: `docs/code/village-trade.md` – Cizí kupci ve vsi (jídlo), Karavany kupců – svět

**Interfaces:**

- Consumes: 2b, 3b (`c.cargo.slaves` z vyúčtování).
- Produces: `caravanLoadKg(c)` = `CARAVANS.loadKg + (c.cargo?.slaves ?? 0) × CARAVANS.slaveCarryKg`; `trade.eaters` = `CARAVANS.people + slaves` (chybí = `CARAVANS.people`); `caravanFoodNeedKg(foodDays: number, eaters = CARAVANS.people): number`; `caravanFoodPlan(foodDays, stock, appleDays, prices?, eaters?)` – víno a med jen na `CARAVANS.people`.

- [x] **Step 1: Write the failing tests**

```ts
it('10 otroků přidá 250 kg nosnosti', () => {
  expect(caravanLoadKg({ ...c, cargo: { slaves: 10 } })).toBe(3_650);
});
it('otroci jedí – potřeba roste s jedlíky, víno jen pro lidi karavany', () => {
  expect(caravanFoodNeedKg(30, 18)).toBeCloseTo((caravanFoodNeedKg(30) * 18) / 8);
  const plan = caravanFoodPlan(30, { wine: 10_000, grain: Infinity }, 0, undefined, 18);
  expect(plan.wine).toBeCloseTo(CARAVANS.people * WINE.ration.noble * 30);
});
it('karavana se 4 otroky pošle eaters 12', ...);
it('otroci se nepředávají vsi k prodeji', ...);
```

- [x] **Step 2–4:** Run → FAIL, implement, `npm run test -w @bohemia/game`, `npm run test:slow -w @bohemia/game`.
- [x] **Step 5–6:** Docs, commit `feat(game): otroci karavany nesou náklad a jedí`

**Hotovo** (7. 12. 2026): `CARAVANS.slaveCarryKg` = `TRADE.porterKg` (25 kg); `application/caravan-trade.ts` –
`caravanLoadKg(c)` = `CARAVANS.loadKg` + otroci v nákladu (`cargo.slaves`) × 25 kg, nový `caravanEaters(c)` =
`CARAVANS.people` + otroci; `freeLoadKg` počítá s nosností otroků; `stop` (`step-caravans.ts`) dá do zápisu
`trade.eaters`, má-li karavana otroky; `CaravanHandout.eaters`; `caravanFoodNeedKg(dny, jedlíci = CARAVANS.people)`
a `caravanFoodPlan(…, prices?, eaters?)` – potřeba energie pro všechny jedlíky, víno a med na příděl jen pro
8 lidí karavany; `addMerchant` předá `trade.eaters`. **Odchylky:** `MarketVisitor.eaters` se neukládá – jídlo
na cestu se plánuje jen při příjezdu (`addMerchant`), kupec jedlíky dál nepotřebuje (jako `costs` v 3a);
`trade.eaters` jen u karavany s otroky (chybí = lidé karavany – zápisy bez otroků beze změny);
`rules-merchants.test.ts` (nové pole). **Návrhy Clauda** (do markets.md v úloze 6): (a) otrok jí jako
dospělý ve vsi (`FOOD_NEED_KG_PER_YEAR.adult`) – kupec ho platí jako dospělého (`TRADE_GOOD_VALUES.slaves`);
(b) jablka do 5 % energie všech jedlíků (otroci jedí i jablka), víno a med jen lidé karavany; (c) seno
beze změny – otroci nejsou tažná zvířata; (d) otrok přidá nosnost i jedlíka až vyúčtováním (zápis
`loaded.slaves`), ne ještě v den nákupu ve vsi – „průběžně“ dává dělení měšce na zastávky. Příklad:
karavana s 10 otroky – nosnost 3 400 → 3 650 kg (díl nosnosti 10 zastávek 340 → 365 kg), jídlo na 30 dní
118,4 → 266,3 kg energie obilí: obilí 98,9 → 246,8 kg (+148 kg ≈ 1,6 mince za výchozí cenu), víno 120 l
a med 0,33 kg beze změny (jen 8 lidí). **Otisky:** zlatá ves (`village-golden`, `-long`) beze změny;
`caravan-food` (nové testy jedlíků), `caravan-trade` (nosnost s otroky, volná nosnost se 2 otroky +50 kg),
`step-caravans` (díl nosnosti se 2 otroky, nový test jedlíků 12 a zápis bez otroků bez `eaters`),
`rules-merchants`; `caravans-years` beze změny (jen komentář) – vsi testu otroky nenabízejí (nabídka otroků
jen od hráče), karavany tu otroky nemají: příjezdy T 29 / S 37, mince na konci (po svíčkách – 5a) T 516 / S 98 / svět 614. `typecheck`, `lint`, `test`, `test:slow`, `format:check`, `check:docs`
prošly; adaptér se nemění (`trade` jde schránkou vsi jako jsonb) – `test:db` netřeba.

### Task 5a: Svíčky – spotřeba vosku

**Files:**

- Modify: `packages/game/src/domain/village/rules/rules-wares.ts` (`CANDLES`)
- Create: `packages/game/src/domain/village/wares/candles.ts`
- Modify: `packages/game/src/domain/village/wares/wares.ts` (`waresDay` – na konci `burnCandles`)
- Modify: `packages/game/src/domain/village/trade/market-stance.ts` (vosk nad roční potřebu)
- Modify: `packages/game/src/domain/village/core/summary.ts` (`VillageSummary.candles?`)
- Test: `packages/game/src/domain/village/wares/__tests__/candles.test.ts`, `core/__tests__/village-golden.test.ts`, `village-golden-long.test.ts`
- Docs: `docs/code/village-livestock.md` (zboží vsi – kde je `waresDay`), `docs/code/village-trade.md` (postoj trhu – vosk)

**Interfaces:**

- Consumes: `communionChurches`-vzor z `trade/wine-need.ts` (kostel s živým knězem), `villageManorId`, `ChurchType`.
- Produces:
  - `CANDLES = { churchKgPerYear: 2, basilicaKgPerYear: 4, manorKgPerYear: 1, winterWeight: 2 }` (hides-honey.md – Spotřeba vosku).
  - `waxYearNeedKg(state: VillageState): number`; `candlesTodayKg(state: VillageState, day: number): { churchKg: number; manorKg: number }`; `burnCandles(state: VillageState, day: number): CandleBurn` (`{ churchKg; manorKg; missing: boolean }`, mutuje `wares.waxKg`).
  - `VillageSummary.candles?: { stockKg: number; churchKgPerYear: number; manorKgPerYear: number; missing: boolean }` – ves bez potřeby klíč nemá.

- [x] **Step 1: Write the failing tests**

```ts
it('kostel s knězem 2 kg, bazilika 4 kg, dvorec 1 kg ročně', () => {
  expect(waxYearNeedKg(villageWith({ churches: ['chancel', 'basilica'], manor: true }))).toBe(7);
  expect(waxYearNeedKg(villageWith({ churches: ['chancel'], priest: false, manor: true }))).toBe(1);
});
it('rok svíček spotřebuje roční potřebu, zimní den dvorce dvojnásob letního', () => {
  expect(sumOverYear((d) => candlesTodayKg(s, d).manorKg)).toBeCloseTo(1);
  expect(candlesTodayKg(s, jan15).manorKg).toBeCloseTo(2 * candlesTodayKg(s, jul15).manorKg);
});
it('málo vosku – napřed kostel, chybí → missing', ...);
it('vosk 0 a žádná potřeba – missing false, souhrn bez candles', ...);
it('trh nabízí vosk nad roční potřebu svíček', () => {
  expect(marketStance(s, day).offer.wax).toBe(Math.floor(s.wares!.waxKg - waxYearNeedKg(s)));
});
```

- [x] **Step 2: Run** – `npm run test -w @bohemia/game -- src/domain/village/wares/__tests__/candles.test.ts` → FAIL.
- [x] **Step 3: Implement** podle Interfaces; denní díl kostela = roční ÷ dny roku, dvorce = roční × váha dne ÷ Σ vah dnů roku (říjen–březen `winterWeight`, jinak 1).
- [x] **Step 4: Run** – `npm run test -w @bohemia/game`; zlatá ves (`village-golden`) a v `npm run test:slow -w @bohemia/game` `village-golden-long` a další otisky se `wares` změní – nové otisky zapsat s komentářem „14. … 6. 12. 2026 – svíčky: dvorec pálí 1 kg vosku ročně (hides-honey.md – Spotřeba vosku)“.
- [x] **Step 5: Docs** – village-livestock.md, village-trade.md.
- [x] **Step 6: Commit** – `feat(game): svíčky v kostele a ve dvorci spotřebují vosk`

**Hotovo** (7. 12. 2026): `wares/candles.ts` – `waxNeedKg` / `waxYearNeedKg`, `candlesTodayKg`,
`burnCandles` (konec `waresDay`) a `candlesSummary` → `VillageSummary.candles?` (typ
`CandlesSummary`). Odchylky a návrhy Clauda: `CANDLES` má navíc `winterFromMonth: 10`
a `winterToMonth: 3` (čísla jen v rules); dny roku jsou skutečná délka roku (365 nebo 366) – rok
spálí přesně roční potřebu i v přestupném roce; dvorec pálí, jen když v něm někdo žije (prázdný
dvorec ani vymřelá ves ne); `missing` se neukládá do stavu – souhrn ho počítá jako víno na přijímání
(vosk nestačí na příští den); ves bez `wares` nic nespálí a zboží nezaloží; vosk ves dál nikdy
neshání. Vlastní potřeba vosku jde do ceny dne sama přes `hostPriceTotals` (D = zásoba − nabídka)
– `price-stance.ts` beze změny, ověřuje `candles.test.ts`. hides-honey.md – Zboží a Obchod: vosk na
svíčky, nabídka nad roční potřebu svíček. Otisky: zlatá ves rok 1 `e24c83c3a060f4bb` (dřív
`b23e0928213b305c`), roky 2 a 3 `db6f6fe302ccd149` a `f199bbf47dc29f09` (dřív `ebb0f0970708c252`
a `e76c9304459e203c`) – vcelku = po kouscích = po dnech s JSON; stav bez `wares.waxKg` je shodný
s HEAD (zlatá ves kostel nemá, vosk po 20 letech 0,58 kg místo 14,9 kg). Testy se zbožím na trhu:
fixtury dávají vosk nad roční potřebu (`+ waxYearNeedKg`) – `market-stance` (nabídka 12 → 11 kg),
`market-merchants`, `market-merchants-purse`, `market-caravans`, `steward-market` (výprava po
kouscích 16 → 15 kg – dvorec od 5. 11. spálí ≈ 0,04 kg); `bee-trees` – fixtura s lidmi a stavbami.
Ostatní otisky v `test:slow` (`market-*-years`, `caravans-years`) beze změny. S nulovou potřebou
svíček dá zlatá ves bit po bitu otisky HEAD. `typecheck`, `lint`, `test`, `test:slow`,
`format:check`, `check:docs` prošly.

### Task 5b: Svíčky v rozhraní

**Files:**

- Modify: `apps/web/lib/village-view.ts` (`VillageView.candles`)
- Modify: `apps/web/components/game/hud/selection/wares.tsx` (Stat vosku červeně, `Tooltip` svíček)
- Test: `apps/web/components/game/hud/__tests__/WaresStock.test.tsx`, `apps/web/lib/__tests__/village-view.test.ts`
- Docs: `docs/code/web-ui.md` nebo sekce panelu zboží (grep `wares-wax`)

**Interfaces:**

- Consumes: `VillageSummary.candles` (5a).
- Produces: vosk v panelu zboží i při zásobě 0, když `candles.missing`; číslo červeně (`missing`); popisek jen ikonami a čísly – kříž víry (ikona z `WineTooltip`) = kg/rok kostelů, ikona dvorce = kg/rok, červeně „chybí“.

- [x] **Step 1: Failing tests** – `WaresStock.test.tsx`: `missing` → `wares-wax` má třídu červené jako víno na přijímání v `TopBar`; popisek ukazuje 2 a 1. `village-view.test.ts`: `candles` se přenese.
- [x] **Step 2–4:** Run (`npm run test -w @bohemia/web -- components/game/hud/__tests__/WaresStock.test.tsx`) → FAIL, implement, PASS; `npm run test:e2e` (sériově).
- [x] **Step 5–6:** Docs, commit `feat(web): chybějící vosk na svíčky červeně v panelu zboží`

**Hotovo** (7. 12. 2026): `VillageSummary.candles` → `VillageView.candles` (`village-view.ts`, typ
v `village-view-types.ts`; ves bez potřeby klíč nemá) → `SelectionDetails` dvorce `candles`
(`selection-details.ts`) → `WaresStock` prop `candles` (`dwelling.tsx`). Chybí-li vosk
(`missing`), `wares-wax` se ukáže i se zásobou 0 a číslo je červeně (`Stat` `alert` –
`text-red-400` jako víno na přijímání v liště). Popisek `WaxTooltip`: „Vosk“, kříž víry
(`FaithCross`) kg/rok kostelů s knězem (`wares-wax-church`), ikona dvorce kg/rok
(`wares-wax-manor`), při `missing` červeně „Vosk na svíčky chybí“ (`wares-wax-missing`). Odchylky:
soubory navíc `village-view-types.ts` (typ `VillageView` žije tam), `selection-details.ts`
a `dwelling.tsx` (panel dvorce bere zboží ze `SelectionDetails`), `parts.tsx` (`Stat` bere
`name` jako `ReactNode`) a test `selection-details.test.ts`; e2e pro panel zboží není, celé
`test:e2e` se pustí před sloučením větve. Návrhy Clauda: chybí-li vosk a ostatní zboží je nula,
ukáže se jen vosk (ne kůže, kožešiny a med s nulou); „chybí“ je jeden řádek pod oběma místy –
souhrn neříká, komu vosk chybí (při nedostatku pálí napřed kostel); kg/rok na celé; ves bez
potřeby svíček má popisek jen „Vosk“ jako dřív. Důsledek 5a, který hráč uvidí: každá ves
s obydleným dvorcem a bez vosku má v panelu dvorce vosk 0 červeně. `typecheck`, `lint`, `test`
(web 3504 testů), `format:check`, `check:docs` prošly.

### Task 6: Měření na kopii `bohemia_play` a dokumenty

**Files:**

- Create: `apps/web/scripts/measure-merchant-economy.ts` (vzor `measure-absence.ts` – `NODE_OPTIONS=--conditions=react-server`, vlastní DB)
- Modify: `docs/design/markets.md` (nová sekce „Rozhodnutí plánu kupecké ekonomiky (návrh Clauda, 6. 12. 2026 – ve hře)“ s body 1–15 výš, Změřeno, Oznámit Martinovi; v „Měšec kupců bez dna“ poznámka, co platí dál), `docs/design/hides-honey.md` (Spotřeba vosku – ve hře), `docs/design/wine.md` (jen odkaz, pokud zmiňuje kupce bez dna)

**Interfaces:**

- Consumes: celý plán.
- Produces: čísla do markets.md – Změřeno.

- [x] **Step 1: Kopie** – `/opt/homebrew/opt/postgresql@17/bin/createdb -U postgres bohemia_measure_merchants` a `pg_dump -U postgres bohemia_play | psql -U postgres bohemia_measure_merchants` (plné cesty; `createdb -T` nejde, na `bohemia_play` běží dev server). `npm run db:migrate` s `DATABASE_URL` kopie.
- [x] **Step 2: Skript** – den po dni 365 herních dnů od dne světa kopie: `stepCaravans` a dopočet všech vsí (táž cesta jako worker – `advanceWorldStep`, hodiny posunuté o den). Výstup: (a) mince, které karavany utratily ve vsích, a mince, které odvezly ze světa (prodej zbroje, nákladu, zbytek měšce při výjezdu); (b) průměrný díl zastávky a zbytek měšce při výjezdu; (c) cena masa, vosku a medu v mincích na trhu vsi s nejvíc příjezdy karavan – první, poslední a nejvyšší za rok; (d) vosk spálený a chybějící ve vsích. Nic nepíše mimo kopii. Bez vsi na trase s karavanami změřit totéž na světě z `caravans-years.test.ts` (vsi T a S) a uvést to.
- [x] **Step 3: Run** – `NODE_OPTIONS=--conditions=react-server nice -n 19 npx tsx apps/web/scripts/measure-merchant-economy.ts --db bohemia_measure_merchants --days 365 | tail -40`; pak `dropdb -U postgres bohemia_measure_merchants`.
- [x] **Step 4: Docs** – markets.md, hides-honey.md; čísla do Změřeno; „Oznámit Martinovi“ (body 2, 4, 7, 9, 10, 14 rozhodnutí a změřený přítok mincí). `npm run check:docs`, `npm run format:check`.
- [x] **Step 5: Commit** – `docs(markets): kupecká ekonomika ve hře, měření přítoku mincí`

**Hotovo** (7. 12. 2026): skript `apps/web/scripts/measure-merchant-economy.ts` (`--db bohemia_measure*`, svět jen
z `WORLD_START` a `WORLD_END` v `.env.local`; krok světa karavan s obalem portů – co krok načetl, uložil a zapsal do
schránek – a `advanceWorldStep` do dne světa; dnešní svíčky z `wares/candles.ts`). Kopie `bohemia_measure_merchants`
(`createdb` + `pg_dump bohemia_play`, `db:migrate` s DATABASE_URL kopie), 365 dní od dne světa 1681, ≈ 4,7 min se
zátěží 4–5, pak `dropdb`; do `bohemia` ani `bohemia_play` se nic nezapsalo. Vsi na trase s karavanami v kopii jsou
(Cestice, Průsmyk, Soutok) – svět z `caravans-years.test.ts` netřeba. Čísla: vjelo 100 karavan (336 000 mincí),
vyjelo 96 se zbytkem 305 705 a 16 800 v nevyúčtovaných dílech; 15 příjezdů kupců, díl vždy 3 360 (jediná zastávka
na trase), kupci utratili čistě 68 mincí (799 kg medu, 16 kg vosku, 235 kg obilí, 96 kg sena), vsi od nich nekoupily
nic; Průsmyk vosk 0,406 → 0,480 a med 0,067 → 0,086 mince, maso výchozí 0,033; svíčky 10 kg spáleno, 0 chybí;
otočení na mýtě 0 (mýto v kopii není), 10 karavan s 0 v ruce po jednom dni. Docs: markets.md – nová sekce
„Rozhodnutí plánu kupecké ekonomiky (návrh Clauda, 6. 12. 2026 – ve hře)“ (body 1–15 s návrhy Clauda z „Hotovo“,
otevřené otázky 1–3 a nález 2b jako otázka 4, Změřeno, Oznámit Martinovi), poznámka v „Měšec kupců bez dna“, bod 4
plánu mostů (mýto z měšce); hides-honey.md – Spotřeba vosku ve hře a Změřeno; gold.md bod 8 – odkaz (zmiňoval měšec
bez dna); wine.md kupce bez dna nezmiňuje – beze změny. `typecheck` (web), `lint` skriptu, `format:check` vlastních
souborů a `check:docs` prošly.

---

## Otázky pro Martina

Jen co návrhy nerozhodly a mění pravidla hry. Plán běží i bez odpovědí (sloupec „Bez odpovědi“).

| #   | Otázka (příklad ze hry)                                                                                                                                                                                                                                                                              | Doporučení                                                                                                                                                                                                                                                   | Bez odpovědi                                                               |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| 1   | Ves má 200 kg uzeného (sní ho do 1. 9.) a obilí nazbyt. Přijedou kupci a chtějí na cestu maso. Prodá jim ho? Podle „vlastní potřeby do příští zabíjačky“ je celé uzené potřeba vsi, takže ne – kupci si vezmou obilí; dřív jim ves s obilím nazbyt prodala celou zásobu masa, sýra i luštěnin.       | ~~Neprodá – maso, sýr a luštěniny si ves nechá; kupci je koupí jen od výprav.~~ **Martin 7. 12. 2026:** „To si musí vyhodnotit vesnice - vyžije i z obilí a kupci mohou za maso nabídnout zajímavou cenu“                                                    | Prodá, kolik nahradí obilí nad pojistkou (Úloha 1b – Odpověď na otázku 1). |
| 2   | 6. 12. jsi vyjmenoval, co kupci vykupují: zlato, šperky, vosk, med, víno, otroky – kožešiny ne, 22. 11. ano. Mají kupci kožešiny dál kupovat?                                                                                                                                                        | Ano – kožešina je lehká a drahá jako med.                                                                                                                                                                                                                    | Kupují dál (seznam beze změny).                                            |
| 3   | ~~Kupec cestou kupuje levně a prodává draze. Má kupovat i zboží, které ven ze světa nepoveze (např. železo za 45 kg obilí/kg), jen aby ho o pár vsí dál prodal dráž? Musel by si pamatovat ceny vsí, kudy jel.~~ **Martin 7. 12. 2026: „Ať ho klidně nakoupí. Zrovna železo je skaldné“** (skladné). | ~~Zatím ne~~ – přeprodává skladné zboží mimo seznam (hřivny, nástroje, dřevěné nářadí, keramika, kůže) podle cen dne, které kupci zapsali do vyúčtování vsí dál na trase; podrobnosti návrh Clauda – markets.md, Rozhodnutí plánu kupecké ekonomiky, bod 16. | Přeprodává (markets.md – bod 16).                                          |

## Oznámit Martinovi (návrhy Clauda, které hráč pocítí)

- Měšec karavany ≈ 3 360 mincí, z toho ≈ 87 % na zlato; kolik se ho opravdu utratí, ukáže měření (úloha 6).
- Mýto platí karavana z celého měšce (i z mincí u kupců ve vsích); otočí se, jen když nemá na mýto ani celý měšec
  (rozhodnutí 7, oprava 7. 12. 2026).
- Ceny se s vlastní potřebou hýbou pomaleji u zboží, kterého má ves hodně, a rychleji u zboží, které jí chybí (rozhodnutí 1).
- Ves prodá kupcům uzené, sýr a luštěniny, kolik jich nahradí obilí nad pojistkou, a pak to obilí sní sama – kupci
  za maso platí 5 × víc než za obilí téže energie (za výchozí ceny); s každým prodejem maso zdraží (Odpověď na otázku 1).
- Dvorec pálí svíce víc v zimě (říjen–březen dvojnásob) – v zimě se vosk rychleji tenčí (rozhodnutí 14).
