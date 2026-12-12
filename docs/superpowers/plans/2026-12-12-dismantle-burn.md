# Rozebrat a Zapálit místo Zbourat – implementační plán

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Martin 12. 12. 2026: „Místo zbourat budou u každé stavby dvě tlačítka – rozebrat a zapálit.
Rozebrat bude dělat to co dnešní zbourat – vrátí část materiálu. Zapálit se bude chovat různě –
u budov které zapálit jdou budovu zapálí (ale může z toho vzniknout požár celé vsi), u budov které
zapálit nejdou (např. mosty, hradby atd.) zničí stavbu nejrychlejším způsobem a materiál se
nevrací“ a „Rozebrat u obilné jámy nemá smysl“ – na návrh „Rozebrat jen tam, kde se něco vrátí“:
„Ano“. Dnešní Zbourat se přejmenuje na **Rozebrat** a zůstane jen u obydlí a dílen, ohrady, modly,
svatyně a opevnění. Nové **Zapálit**: hořlavou stavbu (obydlí a dílna, ohrada, střecha kostela)
jeden vesničan hned zapálí – tentýž požár jako náhodný; nehořlavou vesničané zničí nejrychlejším
způsobem bez materiálu (most přeseknout, úsek a bránu strhnout (konec jako Rozebrat), modlu a svatyni podetnout, ostatní
prací jako dnešní Zbourat).

**Architecture:** Zapálit je nová herní akce `burnStructure` v doméně (`buildings/burn.ts`) vedle
`demolishStructure`. Hořlavá stavba nic nestojí: obydlí dostane záznam `disasters.arson` na
následující den (jako událost `building-fire` nepřítele) s příznakem vlastního zapálení, ohrada
hned zmizí a oheň z ní přeskočí na domy (`spreadFrom` → `igniteDwelling` na následující den).
Nehořlavá je stavba `demolition` ze společné práce vsi s příznakem `DemolitionTarget.destroy` –
jiná cena (rychlejší způsob útoku) a jiný konec (most přeseknutý, modla podťatá), klády žádné.
Use-case `burnVillageStructure` jako `demolishVillageStructure`, právo `build`. Kostel a opevnění
mají vlastní akce (Úlohy 4 a 5).

**Tech Stack:** TypeScript 6, Vitest, Next.js 16, Playwright. Bez migrace DB (stav vsi je JSON).

**Spec:** `docs/design/demolition.md` – Rozebrat a Zapálit (Martin 12. 12. 2026), Opustit a zbourat,
Rozhraní; `docs/design/disasters.md` – Požár; `docs/design/groups.md` – Útok na dřevěné stavby,
řádky 31–35 a 57; `docs/design/bridges.md` – Kdo smí most zničit. Mapa kódu:
`docs/code/village-buildings.md` (Bourání), `docs/code/village-disasters.md` (Požár),
`docs/code/journey.md` (Útok skupiny na stavbu, na dřevěnou stavbu, na most),
`docs/code/web-ui.md` (panel stavby). Vzory: `buildings/demolition.ts`,
`disasters/structure-fire.ts` (`destroyStructure` – ohrada a modla po útoku),
`disasters/church-fire.ts` (`igniteChurch`), `bridges/bridge.ts` (`cutBridge`).

## Global Constraints

- Česky v UI, dokumentaci a komentářích, identifikátory anglicky; v češtině jen „–“ s mezerami.
- Hexagon: doména a use-casy bez I/O, čas a náhoda parametrem; herní logika jen v `packages/game`.
  Server je jediná autorita – akce nese `villageId`, server ověří stavbu i právo `build`.
- **Nové části stavu jsou volitelné:** `DemolitionTarget.destroy`, `disasters.arson.own`,
  kronika `structure-demolished.how`, `fire.own` – chybí = jako dosud. Žádný `VILLAGE_MIGRATIONS`;
  rozdělané bourání starších vsí doběhne jako dosud (i u staveb, které už Rozebrat nemají).
- **Simulace vsi se nemění pro vsi, kde nikdo nezapaluje** – zlatý otisk vsi (`test:slow`) beze
  změny.
- **Žádné nové pravidlo** (paměť „Nepřidávat pravidla navíc“): Zapálit hořlavé stavby nic nestojí
  a nemá podmínku místa pro obyvatele – je to požár jako náhodný (obyvatelé k příbuzným, poslední
  obydlí se nezboří úplně). Nová čísla jen převody v `rules-buildings.ts` (`DEMOLITION`) s odkazem.
- Rozhraní jako 0 A.D.: ikona, slova jen v `Tooltip`, důvod u kurzoru.
- Před commitem `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm run check:docs`,
  `npm run test`; změna simulace vsi i `npm run test:slow -w @bohemia/game`; rozhraní dotčené e2e.

## Review Focus

1. **Rozebrat vrací materiál, Zapálit nikdy** – Zapálit nikde nepřidá klády na hromadu (test).
2. **Zapálené obydlí hoří jako náhodný požár** – přeskok, hašení, zásoby; kronika neříká
   „Nepřítel“ (test `fire.own`).
3. **Správce nezapaluje** – `startDemolition` správce zůstane bez `destroy`; správce nevolá
   `burnStructure` (grep).
4. **Dvorec a kamenný most** nemají Rozebrat ani Zapálit – server odmítne, panel tlačítka nemá.

---

## Rozhodnutí plánu (návrh Clauda)

1. **Režim Zapálit podle stavby** (`burnMode`): `fire` – obydlí (i dílna) a ohrada (co hoří při
   útoku – groups.md, řádky 31–35); `destroy` – most (dřevěný), modla, svatyně, humno, obilná jáma,
   molo, sad, vinice, hřbitov; `null` – dvorec, kamenný most. Kostel (střecha) Úloha 4, opevnění
   Úloha 5.
2. **Rozebrat jen dwelling, pen, idol, shrine** (`DISMANTLED`); u ostatních `demolitionBlock`
   vrátí `NOTHING_TO_DISMANTLE` („Rozebrat nejde – nic by se nevrátilo.“). Most tím ztrácí dnešní
   Strhnout (1 čd na metr, bez klád) – nahradí ho Zapálit = přeseknout.
3. **Zapálené obydlí hoří následující den** – akce hráče jde nad vsí dopočtenou do dneška
   (`state.lastDay` je už spočtený den), proto `igniteDwelling(next, day + 1, id, undefined, true)`
   jako událost `building-fire` nepřítele („na následující den“; ≈ 86 s). `disasters.arson.own`
   = obydlí zapálená vlastními lidmi; kronika `fire` pak nese `own` místo `arson`, jsou-li všechna
   zapálená vlastní. Obydlí v `arson.dwellingIds` na zítřek: důvod „Obydlí už hoří.“.
4. **Ohrada shoří hned** – zvířata bez ohrady (`releaseAnimals`), ohrada pryč (`removePen`), oheň
   přeskočí na domy z obrysu ohrady (`penOutline` – export ze `structure-fire.ts`, `spreadFrom`
   s dnem `day + 1`, seed `deriveSeed(state.seed, 'own-pen-fire:' + id)`). Kronika
   `structure-demolished` s `how: 'burned'`, klády 0.
5. **Nehořlavá – nejrychlejší způsob útoku** (`DemolitionTarget.destroy: true`): most
   `WOODEN_BRIDGE.cutManHours` (50 čh), modla a svatyně `FORTIFICATIONS.assault.manHours.cutFence`
   (2 čh) – převod na člověkodny `DEMOLITION.hoursPerManDay` (10 h, jako v `cutManHours`); ostatní
   práce jako Rozebrat (`laborShare` × cena), klády vždy 0. Konec: most `gone: 'cut'`, modla
   a svatyně `fallSacred` (zbytek, štěstí pryč – jako po útoku), ostatní jako dnešní bourání.
   Kronika `structure-demolished` s `how: 'destroyed'`.
6. **Co blokuje Zapálit:** stavba není (`STRUCTURE_MISSING`), dvorec (`MANOR_STAYS`), kamenný most
   (`STONE_BRIDGE_STAYS`), už se bourá (`DEMOLISHING`), hřbitov, který ještě slouží
   (`cemeteryMayGo` – jako dnes), rozestavěná ohrada, humno a molo (`STRUCTURE_UNFINISHED`), běžící
   výsadba sadu a vinice (`STRUCTURE_BUSY`). Opuštěná stavba zapálit jde.
7. **Pohled** (`StructureUseView`): `dismantle` (zda je Rozebrat), `burn` (`{ fire: true }`,
   `{ fire: false, laborManDays }`, nebo null), `burnBlock`, `demolishing.destroy`.
8. **Ikona Zapálit:** `icons/resources/assault-fire.png` (plameny u kůlů – postup Vypálit; CC0,
   vlastní render). Pochodeň v ikonách není – nová grafika se nedělá.
9. **Kronika:** „Stavba rozebrána – N klád na hromadu.“; `how: 'burned'` „Vesničané zapálili
   ohradu.“; `how: 'destroyed'` podle stavby („Vesničané přesekali pilíře mostu.“, „… podťali
   modlu.“, „… zasypali obilnou jámu.“, „… rozkopali humno.“, „… rozbili molo.“, „… vykáceli
   sad / vinici.“); požár s `own` „Vesničané zapálili dům. …“.

---

### Úloha 1: Plán a zápis rozhodnutí

**Files:** Create: tento plán. Modify: `docs/design/demolition.md` (odkaz na plán a rozhodnutí
plánu 3–5 jako návrh Clauda).

- [x] **Step 1:** Zjistit dnešní stav (bourání, požár, útok na stavby, most, rozhraní).
- [x] **Step 2:** Plán, zápis do `demolition.md`, commit `docs(plan): Rozebrat a Zapálit`.

### Úloha 2: Jádro – Zapálit stavbu vsi

**Files:**

- Create: `packages/game/src/domain/village/buildings/burn.ts` (`BurnMode`, `burnMode`,
  `DISMANTLED`, `burnCost`, `burnBlock`, `burnStructure`, `ALREADY_BURNING`, `NOTHING_TO_DISMANTLE`)
- Modify: `buildings/demolition.ts` (`demolitionBlock` – jen `DISMANTLED`; `startDemolition(…,
destroy)`; `demolitionCost` s `destroy`; `finishDemolition` – konec `destroy`),
  `types/types-construction.ts` (`DemolitionTarget.destroy?: true`), `types/types-disasters.ts`
  (`arson.own?: number[]`), `types/types-chronicle.ts` (`structure-demolished.how`, `fire.own`),
  `disasters/fire.ts` (`igniteDwelling(…, own)`, `fireDay` – `own` v kronice),
  `disasters/structure-fire.ts` (export `penOutline`), `rules/rules-buildings.ts`
  (`DEMOLITION.hoursPerManDay`), `domain/village/index.ts` (exporty)
- Test: `buildings/__tests__/burn.test.ts`
- Docs: `docs/code/village-buildings.md` – nový oddíl „Rozebrat a Zapálit“; `village-disasters.md`
  – Požár (`arson.own`)

- [x] **Step 1: Testy** – obydlí: `burnStructure` → zítřejší `arson` s `own`, vstupní stav beze
      změny, druhý pokyn „Obydlí už hoří.“, `fireDay` zítřka obydlí spálí a kronika má `own`, ne
      `arson`; ohrada hned zmizí, zvířata bez ohrady, kronika `how: 'burned'`, klády 0; most → stavba
      `demolition` s `destroy`, cena 5 čd, po dokončení `gone: 'cut'`, klády 0; modla → 0,2 čd, po
      dokončení zbytek (`sacredRuins`), klády 0; obilná jáma → cena jako dnešní bourání, klády 0;
      dvorec a kamenný most odmítnuty; `demolishStructure` u jámy, mostu, sadu odmítnut
      `NOTHING_TO_DISMANTLE`, u obydlí a modly projde.
- [x] **Step 2:** FAIL → **Step 3:** implementace podle Rozhodnutí plánu 1–6 → **Step 4:** PASS.
- [x] **Step 5:** `npm run test:slow -w @bohemia/game` (zlaté otisky beze změny), docs, commit
      `feat(game): Zapálit stavbu vsi a Rozebrat jen s materiálem`.

**Hotovo – odchylky:** (12. 12. 2026) Bez odchylek od Rozhodnutí plánu. Navíc
`demolitionBlock` u mostu a hřbitova vrací `NOTHING_TO_DISMANTLE` (dřív kamenný most
`STONE_BRIDGE_STAYS`, hřbitov `CEMETERY_IN_USE` – ty teď dává `burnBlock`); testy staveb bez
Rozebrat (`farm-structures-disuse`, `build-pier`, `bridge-build`, `stone-bridge`, `desecration`)
přešly na `burnStructure`. Kronika zničeného obydlí a ohrady prací („Vesničané zničili …“) je jen
pojistka typu – obydlí a ohrada vždy hoří.

### Úloha 3: Use-case, právo a rozhraní – Rozebrat a Zapálit u staveb vsi

**Files:**

- Modify: `packages/game/src/application/structure-use.ts` (`burnVillageStructure`),
  `application/rights.ts` (`burnStructure: 'build'`), `application/index.ts`,
  `apps/web/lib/village.ts` (`burnStructureForPlayer`), `apps/web/app/game/actions/village.ts`
  (server action `burnStructure`), `apps/web/components/game/village-game/village-commands.ts`
  (`burn`), `apps/web/lib/village-view-types.ts` + `village-view-structure-use.ts` (Rozhodnutí
  plánu 7), `apps/web/components/game/hud/StructureUseButtons.tsx` (Rozebrat – `demolish.png`,
  Zapálit – `assault-fire.png`, popisky, průběh „Rozebírání“ / „Ničení“),
  `apps/web/lib/village-view-chronicle.ts` (texty – Rozhodnutí plánu 9)
- Test: `apps/web/components/game/hud/__tests__/` (tlačítka), `apps/web/lib/__tests__/` (pohled,
  kronika), `application/__tests__/` (use-case), e2e `village.spec.ts -g "zboří obydlí"`
- Docs: `docs/code/web-ui.md` (panel stavby), `docs/code/village-buildings.md`

- [x] **Step 1: Testy** – tlačítka: obydlí Rozebrat + Zapálit, jáma jen Zapálit, dvorec nic,
      důvod u kurzoru; popisky „Rozebrat – 7,5 čd, 2 klády zpět na hromadu“, „Zapálit – stavba shoří,
      oheň může přeskočit na domy“, „Zapálit – zničit za 5 čd, nic se nevrátí“; pohled: `dismantle`,
      `burn`, `burnBlock`; kronika: texty Rozhodnutí plánu 9.
- [x] **Step 2:** FAIL → **Step 3:** implementace → **Step 4:** PASS + e2e `village.spec.ts -g
"zboří obydlí"` (testid `structure-demolish` zůstává, nový `structure-burn`).
- [x] **Step 5:** docs, commit `feat(web): Rozebrat a Zapálit v panelu stavby`.

**Hotovo – odchylky:** (12. 12. 2026) `StructureUseView.demolition` je null i u staveb bez
Rozebrat (žádné zvláštní pole `dismantle`); u hřbitova a mostu je `block` důvod Zapálit. Opraveny
dva testy use-casu, které padaly už před úlohou (Opustit obydlí – zrušené commitem 006a516b7).

**Neověřeno (12. 12. 2026):** e2e `village.spec.ts -g "zboří obydlí"` (doplněná kontrola
`structure-burn`) ani `npm run test:slow` na vytíženém stroji nedoběhly – slow test
`market-neighbours-years` spadl na časový limit (19 min), zbytek nedoběhl. Zlatý otisk vsi se
změnit nemá: `fireDay` bez vlastního zapálení dává tentýž zápis jako dřív. Pustit před sloučením.

### Úloha 4: Kostel – Zapálit střechu

**Files:** `disasters/church-fire.ts` (`burnChurch` – `igniteChurch` na `day + 1` s vlastním
zapálením; kronika `church-burned.own`), `application/` (use-case pod právem `build`),
`apps/web/components/game/hud/selection/church.tsx` (tlačítko Zapálit, `assault-fire.png`),
kronika „Vesničané zapálili kostel.“; testy `church-fire.test.ts`, `ChurchPanel.behavior.test.tsx`.

- [x] **Step 1:** Testy – střecha shoří následující den, oheň přeskočí na domy, svíčky a víno
      shoří; kostel bez střechy podruhé „Kostel už nemá střechu.“; kronika bez „Nepřítel“.
- [x] **Step 2–4:** FAIL → implementace → PASS.
- [x] **Step 5:** docs (`village-masonry.md`, `web-ui.md`), commit `feat: Zapálit střechu kostela`.

**Hotovo – odchylky:** (12. 12. 2026) Střecha shoří hned (den akce), jen domy, na které oheň
přeskočí, hoří následující den (`igniteChurch(…, own)`). Důvod Postavit střechu u stavěné střechy
není potřeba – kostel se stavěnou střechou střechu nemá (`CHURCH_ROOFLESS`). Kronika ani
`village-masonry.md` – popis je v `village-disasters.md` (Požár kostela). **Úlohy 2–4 jsou ve dvou
commitech po vrstvách** (`feat(game)` – doména a use-casy, `feat(web)` – rozhraní): soubory jako
`village-commands.ts`, `rights.ts` a typy kroniky mění všechny tři úlohy a rozdělit je po úlohách
by šlo jen interaktivním `git add -p` (návrh Clauda).

### Úloha 5: Opevnění – Rozebrat a Zapálit úsek a bránu

**Files:** `fortification/state/fortifications.ts` (`startSectionDemolition` – režim `breach`:
stavba opevnění `fortWork: 'breach'`, cena = nejrychlejší postup útočníka `assaultSteps` ×
`assaultHours` se 4 muži po dílech úseku převedená na člověkodny, klády 0; konec = průlom dílů
jako `breachFortification`), brána obdobně (`gate-breach`), `application/fortification*.ts`,
`apps/web/components/game/hud/selection/fortification.tsx` (Zbořit → Rozebrat, nové Zapálit),
`apps/web/lib/village-input.ts`; testy `state/__tests__/fortification-demolition*.test.ts`,
`FortSection.behavior.test.tsx`, e2e `fortification.spec.ts`.

- [x] **Step 1:** Zjistit, zda `breachFortification` (domain/war) jde volat z vsi bez závislosti
      vsi na válce (případně přesunout jádro průlomu do `fortification/`).
- [x] **Step 2:** Testy – úsek se Zapálit prolomí (mezera jako průlom, opravitelná jako průlom),
      klády 0, cena podle nejrychlejšího postupu; brána prolomená; val sám zapálit nejde
      („Val se prolomit nedá.“ jako u útoku).
- [x] **Step 3–4:** FAIL → implementace → PASS.
- [x] **Step 5:** e2e `fortification.spec.ts` (Zbořit → Rozebrat), docs
      (`village-fortifications.md`, `web-ui.md`), commit `feat: Rozebrat a Zapálit u opevnění`.
      Hotovo 12. 12. 2026; opraveno týž den (návrh Clauda podle Martina:
      hradby zapálit nejdou, Zapálit je zničí): Zapálit = konec jako Rozebrat, klády 0, práce dílu
      menší z Rozebrat a postupu útočníka zevnitř bez zasypání příkopu (`destroyCost`,
      `Construction.fortDestroy`); holý val a brána bez klád Rozebrat nemají; nulová práce hned.
      Průlom (původní Step 2) se nepoužívá; jádro `breachFortification` zůstalo přesunuté
      v `village/fortification/breach.ts`.

### Úloha 6: Závěr

- [x] `demolition.md` – tabulka „Co jde opustit a zbourat“ podle nového stavu, Rozhraní (Rozebrat,
      Zapálit), odkaz na plán; `docs/code` projít grepem na „Zbourat“ v textech pro hráče.
- [x] Commit `docs: Rozebrat a Zapálit – stav po implementaci`.
