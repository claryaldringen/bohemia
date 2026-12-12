# Upozornění jen to, na co je potřeba reagovat – implementační plán

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Martin 12. 12. 2026: „V upozornění je teď jen, že se někdo vrátil, což je informace k hovnu a nechápu, proč tam je. V upozorněních by měly být věci, na které je potřeba reagovat“; rozdělení schválil „Ano, sedí“. Záložka Upozornění v knize ukáže jen uložená upozornění, na která hráč má reagovat, a k nim stavy vsi, které trvají a čekají na hráče (jméno syna, odchod mladšího syna, rodina čeká na dům, trvalé problémy vsi). Ostatní zprávy patří do Kroniky.

**Architecture:** Rozdělení je čistá funkce jádra `noticeNeedsAction(kind)` v `application/notices.ts` (vyčerpávající `switch` přes `PlayerNoticeKind` – nový druh bez zařazení neprojde typecheckem). Port `NoticeRepository.page` dostane volitelný filtr druhů, server action `getNotices` ho plní jen druhy „k reakci“ – číslo nepřečtených se počítá ze stejné stránky, takže zprávy do kroniky ho nezvyšují. Stavy vsi nejsou uložené zprávy: web je odvozuje z pohledu vsi (`lib/action-notices.ts`, čistý modul) a záložka je ukáže nad uloženými, dokud trvají. Zprávy do kroniky, které v kronice ještě nejsou, zapíše jádro přes schránku vsi (`chronicleHouses`, tělo `chronicle`) – rod do sídelní vsi, zpráva vsi do kroniky té vsi.

**Tech Stack:** TypeScript 6, Vitest, Next.js 16, Drizzle/PostgreSQL (bez migrace DB), Playwright.

**Spec:** `docs/design/absence.md` – odrážka „Upozornění jen to, na co je potřeba reagovat“; `docs/code/web-ui.md` – Kniha, Panel Upozornění; `docs/code/world.md` – Upozornění mezi hráči.

## Global Constraints

- Česky v UI, dokumentaci a komentářích, identifikátory anglicky; v češtině jen „–“ s mezerami, nikdy „—“.
- Hexagon: rozdělení druhů v jádře (`packages/game`), web jen zobrazuje; adaptér jen filtruje dotaz.
- **Žádné nové pravidlo hry a žádné nové číslo** – mění se jen, kde se zpráva ukáže.
- Rozhraní jako 0 A.D.: stavy v záložce jsou krátké řádky s ikonou tónu, bez nových popisků a průvodce.
- Migrace DB: žádná (filtr jde přes existující sloupec `kind`; index `(player_id, id)` stačí – druhů je pár desítek a stránka 31 řádků).
- Nové části stavu vsi žádné – zápisy kroniky jdou existujícím tělem schránky `chronicle`.
- Před commitem `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm run check:docs`, `npm run test -w @bohemia/web`; změna jádra i `npm run test`; změna adaptéru i `TEST_DATABASE=bohemia_test_arch npm run test:db`; e2e jen dotčené specy (`E2E_PORT=3018 TEST_DATABASE=bohemia_test_arch`).
- Rozhodnutí v dokumentech: Martinova slova s datem, vlastní jako „návrh Clauda“. Každá úloha zapíše změnu do příslušného `docs/code/*.md`.

## Review Focus

1. **Nic se neztratí** – každý druh „do kroniky“ je v kronice (už dnes, nebo ho doplní Úlohy 3–5); dokud úloha neproběhne, zpráva se ukáže aspoň jako mizející řádek nahoře (beze změny).
2. **Vyčerpávající rozdělení** – `noticeNeedsAction` je `switch` bez `default`; nový druh upozornění musí autor zařadit.
3. **Číslo u knihy** – nepřečtená uložená „k reakci“ + stavy vsi, které trvají; zprávy do kroniky číslo nezvyšují.
4. **Stránkování** – filtr druhů v `page` nerozbije `olderThan` (stránka se plní jen druhy „k reakci“).

---

## Rozhodnutí plánu (návrh Clauda)

1. **Rozdělení druhů** (absence.md – Upozornění jen to, na co je potřeba reagovat; zařazení druhů, které návrh výslovně nejmenuje, je návrh Clauda):

   | K reakci (Upozornění)                                                                                                                                                                                                                                            | Do kroniky                                                                                                                                                |
   | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
   | `war-declared`, `foreign-army`, `army-warned`, `party-attacked` (nebezpečí)                                                                                                                                                                                      | `campaign-returned`, `campaign-disbanded`, `journey-returned`, `refuge-arrived`, `refuge-caught`, `messenger-caught` (návraty a útěk)                     |
   | `negotiation-offer`, `negotiation-counter`, `newcomer-request`, `complaint-filed`, `complaint-answered`, `help-asked`, `protection-requested`, `summons-open`, `levy-pending`, `pledge-broken`, `passage-announced`, `protection-ending` (někdo čeká na odpověď) | `negotiation-accepted`, `negotiation-rejected`, `negotiation-withdrawn`, `negotiation-expired` (jednání)                                                  |
   | `player-succession` (rod)                                                                                                                                                                                                                                        | `invite-accepted`, `newcomer-accepted`, `newcomer-assigned`, `newcomer-taken`, `invitee-played` (nováčci a pozvaní)                                       |
   | `newcomer-rejected-all` – nováček musí zvolit znovu (návrh Clauda)                                                                                                                                                                                               | `judgment-given`, `pledge-decided`, `pledge-defied`, `levy-sent`, `levy-steward`, `vassalage-renounced`, `breakaway`, `blocked` (soud, odvody, vazalství) |
   | `patrol-stopped` – hlouček stojí u hlídky a čeká na rozkaz (návrh Clauda)                                                                                                                                                                                        | `summons-sent`, `summons-lapsed`, `summons-steward`, `protection-sent`, `protection-recalled`, `passage-answered` (svolání, ochrana, průchod)             |
   | `caravan-raid` – Martin 8. 12. 2026 o přepadení: „Chci upozornění“ – zůstává v Upozorněních (rozhodnuto, viz Rozhodnutí 7)                                                                                                                                       | `group-traded`, `group-trade-refused`, `christianity-known`, `village-surrendered` (jen starší záznamy)                                                   |

2. **Starší uložená upozornění druhů „do kroniky“ se v knize prostě nezobrazí, převod netřeba.** Filtr je v dotazu (`page` s druhy), takže starší i nové řádky téhož druhu se chovají stejně; řádky v tabulce zůstanou (strop `NOTICES_KEPT_PER_PLAYER` je časem smaže). Převádět je do kroniky zpětně nemá smysl: většina druhů v kronice už je (Tabulka „Už v kronice“ níž), u ostatních jde o zprávy před spuštěním světa (dev a testovací data) – po ostrém spuštění vznikají zápisy kroniky rovnou (Úlohy 3–5).
3. **Mizející řádky nahoře zůstanou, jak jsou** – upozornění vsi (`village-notices.ts`) i doručená upozornění mezi hráči (`takeUnread` → `playerNoticeLine`). Řádek je okamžitá zpráva u hry, která sama zmizí a nic neukládá; Martinova výtka mířila na záložku knihy, kde zpráva zůstává.
4. **Stavy vsi v záložce** jsou nad uloženými upozorněními v pořadí: muž rodu čeká na jméno, mladší syn volí, kam odejde, ves při poplachu čeká na rozhodnutí (Úloha 6), trvalé problémy vsi a rodina čeká na dům. Problémy jsou podmnožina `villageNotices(view)`: `rationing` (i „Ves šetří na osivo“), `hungry`, `starving`, `stalled`, `no-charcoal`, `no-ore`, `no-clay`, `no-wood`, `carpenter-no-wood`, `emergency-threshing`, `threshing-floor-short`, `cemetery-full`, `pen-short`, `oxen-short`, `horses-short`, `full-household` (rodina čeká na dům). „Chybí osivo“ (`seed-short`) je v pohledu jen jednorázová událost kroniky, ne trvající stav – do záložky nejde (odchylka od výčtu návrhu; trvalý stav by byl nové pole pohledu).
5. **Klik na stav:** jméno → panel jména (`openLineName`), odchod → zavře knihu (panel odchodu je nahoře ve vsi vidět, dokud odchod čeká), poplach → panel dvorce s varováním; problémy vsi nic neotevírají.
6. **Číslo u knihy** = nepřečtená uložená upozornění „k reakci“ + počet stavů vsi, které trvají (stav se počítá, dokud trvá – „Ukazují se, dokud trvají, a číslo u knihy je počítá“). Knihu rovnou na Upozorněních ale otevře jen nové uložené upozornění, ne trvající stav.

7. **Přepadení karavany (`caravan-raid`) zůstává v Upozorněních** – Martin 8. 12. 2026: „Chci upozornění“. V kronice vsi je navíc jako zpráva (`tiding`), záložka ho ukazuje jako nebezpečí.

### Už v kronice (nezdvojovat)

| Druh upozornění                                                     | Zápis kroniky                                                                            |
| ------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `negotiation-accepted` / `-rejected` / `-withdrawn` / `-expired`    | `negotiation-accepted`, `negotiation` (`step`) – `negotiate.ts`, `negotiation-expiry.ts` |
| `vassalage-renounced`, `breakaway`, `blocked`, `christianity-known` | stejnojmenné zápisy (`renounce.ts`, `blocks.ts`, `advance-christianity.ts`)              |
| `levy-sent`, `levy-steward`                                         | `levy` (`annual-levies.ts`)                                                              |
| `pledge-defied`                                                     | `war` `declared` (`chronicleWar` v `pledge.ts`)                                          |
| `journey-returned`, `campaign-returned`                             | `people-back` (`away-ends` → `returnHome`), u tažení i `raid`                            |
| `refuge-caught`, `messenger-caught`                                 | stejnojmenné zápisy                                                                      |
| `group-traded`                                                      | `group-trade` (`group-trade-apply.ts`)                                                   |
| `summons-lapsed`                                                    | `no-show` (druh se dnes neposílá)                                                        |

---

### Úloha 1: Rozdělení druhů a kniha jen „k reakci“

**Files:**

- Modify: `packages/game/src/application/notices.ts` (`noticeNeedsAction(kind: PlayerNoticeKind): boolean`, `ACTION_NOTICE_KINDS: readonly PlayerNoticeKind[]`; `NoticeRepository.page(playerId, beforeId, limit, kinds?)`), `packages/game/src/application/__tests__/in-memory-notices.ts` (filtr), `packages/db/src/adapters/notice-repository.ts` (`inArray(kind, kinds)`), `apps/web/app/game/actions/view.ts` (`getNotices` s `ACTION_NOTICE_KINDS`)
- Test: `packages/game/src/application/__tests__/notices.test.ts`, `packages/db/src/adapters/__tests__/notice-repository.db.test.ts`
- Docs: `docs/code/web-ui.md` (Panel Upozornění), `docs/code/world.md` (Upozornění mezi hráči)

- [x] **Step 1: Testy** – `noticeNeedsAction`: `journey-returned`, `campaign-returned`, `negotiation-accepted` false; `negotiation-offer`, `war-declared`, `player-succession` true; `ACTION_NOTICE_KINDS` obsahuje právě druhy s true. In-memory `page` s druhy vrátí jen ty druhy. db: `page` s druhy vynechá ostatní a stránkuje přes `beforeId` jen mezi vybranými.
- [x] **Step 2:** FAIL → **Step 3:** implementace → **Step 4:** PASS; `npm run test`, `npm run test:db`.
- [x] **Step 5:** docs, commit `feat(game): upozornění v knize jen k reakci`.

**Hotovo – odchylky:** (12. 12. 2026) `ACTION_NOTICE_KINDS` se skládá z úplného výčtu druhů (`Record<PlayerNoticeKind, true>` – kompilátor hlídá i výčet, nejen `switch`). Adaptér s prázdným seznamem druhů vrátí prázdnou stránku bez dotazu. FAIL z Kroku 2 pozorován u testů jádra (4 testy); db test napsán spolu s adaptérem.

### Úloha 2: Stavy vsi k reakci v záložce Upozornění

**Files:**

- Create: `apps/web/lib/action-notices.ts` (`ActionNotice { key; kind; tone; text; count?; open: 'line-name' | 'departure' | null; personId? }`, `villageActionNotices(view: VillageView | null, gameOver: boolean): ActionNotice[]`, `ACTION_VILLAGE_NOTICES`)
- Modify: `apps/web/components/game/hud/NoticesPanel.tsx` (sekce `notices-now` nad uloženými, `notice-action` s `data-kind`, klik `onAction`), `apps/web/components/game/village-game/VillagePanels.tsx`, `apps/web/components/game/VillageGame.tsx`, `apps/web/components/game/village-game/use-history-panels.ts` (číslo knihy = nepřečtená + stavy)
- Test: `apps/web/lib/__tests__/action-notices.test.ts`, `apps/web/components/game/hud/__tests__/NoticesPanel.behavior.test.tsx`
- Docs: `docs/code/web-ui.md` (Panel Upozornění)

- [x] **Step 1: Testy** – bez vsi a u vymřelé nic; syn bez jména → `line-name` s počtem a `personId`; čekající odchod (bez výjezdu) → `departure` se zbývajícími dny; hlad, stavby stojí, plný hřbitov, rodina čeká na dům → řádky z `villageNotices`, zprávy (`cart-made`, počasí…) ne. Panel: stavy nad uloženými, klik na stav s `open` volá `onAction`, bez `open` není tlačítko.
- [x] **Step 2:** FAIL → **Step 3:** implementace → **Step 4:** PASS; `npm run test -w @bohemia/web`.
- [x] **Step 5:** docs, commit `feat(web): stavy vsi k reakci v záložce Upozornění`.

**Hotovo – odchylky:** (12. 12. 2026) Testy `villageActionNotices` jsou v `lib/__tests__/village-notices.test.ts` (sdílí velkou kostru pohledu `view()`), ne v novém souboru. Modul vznikl před testem – FAIL kroku 2 nebyl pozorován. Stavy počítá `useHistoryPanels` (`actionNotices`, `noticesUnread`) – jedno číslo pro lištu, knihu i záložku. Klik na stav vždy zavře knihu (`book.close`), jméno navíc otevře panel. Knihu na záložce Upozornění otevře jen nové uložené upozornění (`useBook` dostává `noticeHistory.unread`, ne `noticesUnread`) – trvalý stav jako šetření jídlem by jinak nedovolil otevřít naposledy otevřenou záložku (spadl na tom e2e „panel Kronika“; návrh Clauda). e2e: `village.spec.ts` – „jména rodu“ teď syna pojmenuje přes záložku Upozornění (stav, číslo u knihy, klik otevře panel jména) – z Úlohy 7 předběhlo.

### Úloha 3: Kronika – útěk a výpravy

**Files:**

- Modify: `packages/game/src/domain/war/evacuation.ts` (k `refuge-arrived` zápis `chronicle` do domovské vsi – nový zápis `refuge-arrived { people; villageId; villageName }` v `types-chronicle.ts`, text ve `village-view-chronicle.ts`, maskování jména v `mask-village-names.ts`), `packages/game/src/domain/war/journey-trade.ts` (k `group-trade-refused` zápis do domovské vsi skupiny – `group-trade-refused { reason }`)
- Ověřit: `campaign-disbanded` – rozpad tažení má v kronice jen `people-back`; když chybí věta o rozpadu, doplnit `campaign` `disbanded` (typ už existuje).
- Test: `packages/game/src/domain/war/__tests__/evacuation*.test.ts`, `journey-trade*.test.ts`, `apps/web/lib/__tests__/village-view-chronicle*.test.ts`

- [x] **Step 1: Testy** – po dojití uprchlíků má domovská ves v kronice „Lidé došli do hradiště X.“ (odmítnutý obchod skupiny – viz odchylky).
- [x] **Step 2:** FAIL → **Step 3:** implementace (zápis jen tam, kde se dnes posílá upozornění; `ref` z klíče taktu) → **Step 4:** PASS; `npm run test`.
- [x] **Step 5:** docs (`docs/code/war.md`), commit `feat(game): příchod uprchlíků do hradiště v kronice`.

**Hotovo – odchylky:** (12. 12. 2026) Zápis jde domovské vsi vždy (i bez pozorovatele, kterému jde upozornění), týž den jako `refuge-hidden`. `group-trade-refused` do kroniky **nejde** (návrh Clauda): odmítnutí je okamžitá odpověď na rozkaz hráče u hry (ukáže ho řádek nahoře), ne událost vsi – provedený obchod v kronice je (`group-trade`). `campaign-returned` a `campaign-disbanded` jádro už neposílá (návrat tažení je `journey-returned` + `people-back` / `raid` v kronice) – nic k doplnění. Implementace vznikla před testem – FAIL kroku 2 nebyl pozorován.

### Úloha 4: Kronika – soud, slib míru, svolání, ochrana, průchod

**Files:**

- Modify: `packages/game/src/application/judgment.ts` (`judgment-given` → zápis `judgment { lord; plaintiff; defendant; verdict }` do kronik obou stran), `pledge.ts` (`pledge-decided` → `pledge-decided { lord; attacker; defender; verdict }`), `summons.ts` (`summons-sent`, `summons-steward` → `summons-sent { vassal; men; steward? }` pánovi i vazalovi), `protection.ts` (`protection-sent`, `protection-recalled` → `protection { step; lord; men? }` vazalovi), `passage.ts` (`passage-answered` → `passage-answered { name; trust }` ohlašovateli); nové zápisy v `types-chronicle.ts`, texty ve `village-view-chronicle.ts`
- Zápis vždy přes `chronicleHouses` **po** transakci (vzor `blocks.ts`), `ref` z id dialogu, sporu či průchodu.
- Test: stávající testy use-casů (`judgment.test.ts`, `pledge.test.ts`, `summons.test.ts`, `protection.test.ts`, `passage.test.ts`) – schránka sídelní vsi obsahuje zápis; texty kroniky.

- [x] **Step 1: Testy** → **Step 2:** FAIL → **Step 3:** implementace → **Step 4:** PASS; `npm run test`.
- [x] **Step 5:** docs (`docs/code/vassalage.md`, `docs/code/war.md`), commit `feat(game): rozsudky, svolání a ochrana v kronice`.

**Hotovo – odchylky:** (12. 12. 2026) Komu jde zápis (návrh Clauda): rozsudek žalobci i obžalovanému (pánovi ne – rozhodl sám), `pledge-decided` útočníkovi a napadenému (i když vypoví NPC pán), `passage-answered` **oběma** rodům jako `passage-announced` (plán: jen ohlašovateli), svolání pánovi i vazalovi, ochrana jen vazalovi. `summons-steward` nemá vlastní zápis: `dispatchSummons` píše jeden zápis `summons-sent` i pro odpověď správce (`steward` – „Správce za Ctibora poslal na svolání 2 muže.“); zápis nese i `escort`, `riders` a `lead` jako upozornění. `ref` ochrany: poslání z prvního poslaného muže (každé poslání jiní muži), odvolání z `protectionRef` a dne. Texty kroniky v novém `village-view-chronicle-vassalage.test.ts`. Testy use-casů jsem rozšířil až po implementaci – FAIL kroku 2 nebyl pozorován.

### Úloha 5: Kronika – nováčci a pozvaní

**Files:**

- Modify: `packages/game/src/application/enter-game.ts` (`invite-accepted` → `negotiation-accepted { lord; vassal }` oběma, jako přísaha z jednání), `newcomers.ts` (`newcomer-accepted`, `newcomer-assigned` → totéž; `newcomer-taken` → `negotiation` `withdrawn` pánovi), `succession-credits.ts` (`invitee-played` → nový zápis `invitee-played { name }` pánovi)
- Test: `enter-game.test.ts`, `newcomers.test.ts`, `succession-credits.test.ts`

- [x] **Step 1: Testy** → **Step 2:** FAIL → **Step 3:** implementace → **Step 4:** PASS; `npm run test`.
- [x] **Step 5:** docs (`docs/code/world.md`, `docs/code/vassalage.md`), commit `feat(game): přijetí nováčka a pozvaného v kronice`.

**Hotovo – odchylky:** (12. 12. 2026) `newcomer-accepted` (pán přijal žádost) nepotřeboval nic – žádost nováčka nese přísahu, takže `acceptNegotiation` zapisuje `negotiation-accepted` do obou kronik už dnes (test to teď hlídá). `newcomer-assigned` – zápis `negotiation-accepted` jen u losu s pánem (`drawNewcomerLot`, ref `newcomer-lot:<rod>`); „Týden uplynul – začínáš svobodný.“ do kroniky nejde (nic se nestalo). `invite-accepted` nemůže být `negotiation-accepted`: pozvaný v tu chvíli nemá ves ani hlavu rodu (jméno neexistuje) – nový zápis `invite-accepted` bez jména jen pánovi („Pozvaný přijal pozvánku a stal se vazalem rodu.“). `invitee-played { name? }` – bez hlavy rodu pozvaného bez jména. Porty vsí jsou volitelné (`InvitationDeps.villages`, `SuccessionCreditDeps.villages`; web a worker je předávají). Docs jen `docs/code/world.md` (tam pozvánky a nováčci žijí). FAIL kroku 2 pozorován (3 testy).

### Úloha 6: Poplach – ves čeká na rozhodnutí hráče

Dnes se hráči ukáže uložené upozornění `army-warned` (zůstává v záložce, klik otevře panel dvorce s varováním). Trvající stav „ves čeká, co hráč rozhodne“ pohled vsi nemá – `AlarmView` se načítá jen s otevřeným dvorcem.

**Files:**

- Modify: `apps/web/lib/village-view-types.ts` + skladba pohledu (`alarmPending: boolean` – ves je varovaná, `decided` chybí a rozhoduje hráč – `deciderOf` → `player` / `ask`), `apps/web/lib/action-notices.ts` (stav `alarm`, klik otevře dvorec – `openAlarmRef`)
- Test: skladba pohledu, `action-notices.test.ts`

- [x] **Step 1: Testy** → **Step 2:** FAIL → **Step 3:** implementace → **Step 4:** PASS.
- [x] **Step 5:** docs (`docs/code/war.md` – Varování, `docs/code/web-ui.md`), commit `feat(web): poplach čeká na hráče v záložce Upozornění`.

**Hotovo – odchylky:** (12. 12. 2026) Stav počítá jádro – nový use-case `alarmAwaitsPlayer(deps, { playerId, villageId })` v `application/alarm-view.ts` (nejnovější varování vsi hráče jako pohled, poplach neskončil, `AlarmVillage.decided` chybí), ne skladba pohledu na webu. Místo `deciderOf` stačí „nikdo nerozhodl“: správce, který rozhoduje, zapíše `decided` v témž taktu, kdy ves varování dostala; když na hráče čeká (`waitedForPlayer`), hráč pořád smí rozhodnout. Pohled nese `alarmPending?: true` (volitelné – fixtury pohledu se nemění); správce cizí vsi ho nedostane. Text stavu „Cizí vojsko – ves čeká na rozhodnutí“ (návrh Clauda), klik otevře dvorec (`openAlarmRef`). Rozhodnutí zapíše až bod výpravy, proto `use-village-sync` dočte pohled na signál `alarm` téže vsi – jen dokud ves čeká. FAIL kroku 2 pozorován u testu jádra.

### Úloha 7: e2e a dokončení

**Files:**

- Modify: `apps/web/e2e/multiplayer.spec.ts` („pomoc na žádost“ – kniha ukáže upozornění k reakci; zpráva do kroniky v záložce není), `apps/web/e2e/village.spec.ts` (záložka Upozornění ukáže „Syn vojvody čeká na jméno“ a klik otevře panel jména)

- [x] **Step 1:** e2e dotčené specy (`E2E_PORT=3018 TEST_DATABASE=bohemia_test_arch npx playwright test <soubory> --workers=1 --reporter=line`).
- [x] **Step 2:** `docs/design/absence.md` – poznámka „naprogramováno“ u odrážky; commit `test(web): upozornění k reakci v e2e`.

**Hotovo – odchylky:** (12. 12. 2026) `village.spec.ts` „jména rodu“ (stav jména v záložce, klik otevře panel jména) přidala už Úloha 2. `multiplayer.spec.ts` „pomoc na žádost“ vloží vedle splátky (k reakci) i zprávu do kroniky `invitee-played` a ověří, že ji záložka neukáže; po zavření knihy už nečeká číslo 0 – trvající stavy vsi (v testu stáda bez místa v ohradách) číslo počítají dál (Úloha 2), přečtená splátka ne. e2e „jména rodu“, „panel Kronika“ a „pomoc na žádost“ prošly; stav poplachu e2e nemá (varování potřebuje výpravu útočníka – pokrývají ho unit testy `alarmAwaitsPlayer` a `villageActionNotices`). Přepadení karavany zapsáno jako Rozhodnutí 7, otázka pro Martina odpadla.

## Co se oproti dnešku změní

- Záložka Upozornění ukáže jen zprávy, na které má hráč reagovat; návraty, výsledky jednání, rozsudky a podobné zprávy v ní nejsou (najde je v Kronice).
- Nahoře v záložce jsou stavy, které trvají: muž rodu čeká na jméno, mladší syn volí odchod, rodina čeká na dům, ves hladoví, stavby stojí… Číslo u knihy je počítá.
- Mizející řádky nahoře ve vsi beze změny.

## Otázky pro Martina

Žádné – přepadení karavany rozhodl Martin 8. 12. 2026 („Chci upozornění“, Rozhodnutí 7).
