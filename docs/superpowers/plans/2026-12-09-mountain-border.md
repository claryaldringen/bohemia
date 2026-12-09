# Hranice světa po horách – implementační plán

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Svět uzavře nepravidelný pás horských map (vnitřek ≈ 31 000 map, hranice ≈ 85–115 map od středu), řeky v kotlině tečou ke 1–3 průlomům ven, stezky opouštějí svět jen branami, okrajové mapy mají k horám neprůchozí masiv a mapa světa (dev) to vše kreslí.

**Architecture:** Nová čistá funkce seedu světa – **maska světa** (`world/skeleton/world-mask.ts`: vnitřek, hory, obdélník) s mezipamětí po seedu – nahradí kruh `x² + y² ≤ 100²` ve všech volajících. Odvodnění se z nekonečného „na jih“ změní na konečný strom nad maskou (Dijkstra od průlomů s šumem cen, povodí = přesně velikost podstromu), spočítaný jednou na seed. Stezky zůstávají sítí uzlů, ale spojení se roztřídí na vnitřní, bránu a zrušené. Výřez mapy dostane volitelné strany k horám; generátor krajiny z nich postaví masiv podél okraje (jako masivy průsmyku) a mřížka pochodu jeho vnější pás neprojde.

**Tech Stack:** TypeScript 6, Vitest, Next.js 16 (jen vývojová mapa světa), bez migrace DB.

**Spec:** `docs/design/world-skeleton.md` – Hranice po horách (Martin 9. 12. 2026), Hranice světa (Martin 4. 12. 2026), Řeky – odvodnění po políčkách, Body na okraji, Mapa z kostry – generátor krajiny, Uložení, verze vrstev a vývojová sídla. Mapa kódu: `docs/code/world.md` (Mřížka a umístění, Kostra světa, Popis světa – Mapa světa), `docs/code/landscape.md` (Kostra světa na mapě, Prémie na kostře, vrstva překážek), `docs/code/war.md` (Pohyb vojska – Mřížka), `docs/code/village-disasters.md` / `village-contagion.md` (vlny).

## Global Constraints

- Česky v UI, dokumentaci a komentářích, identifikátory anglicky; v češtině jen „–“ s mezerami, nikdy „—“.
- **Jen deterministická matematika** v `world/skeleton/**`, `landscape/skeleton/**`, `landscape/premium/**`, `war/**` (ESLint `DETERMINISTIC_LAYER_FILES`): úhel jen `detAtan2`, žádné `Math.sin/cos/atan2/hypot/log` ani `**`; hashe `cellUnit` se solí `SKELETON_SALT`. Server i prohlížeč musí dát bit po bitu stejnou masku, odvodnění i výřez.
- Hexagon: doména a use-casy bez I/O, bez `Date.now()`, `new Date()` bez argumentu a `Math.random()`; web a worker jen předávají `worldSeed`.
- **Do nasazení se smí** (paměť „Krajiny zpětně do spuštění“, design – Mění se graf kostry): měnit graf kostry, přepsat zlatý otisk kostry, měnit současnou vrstvu terénu a překážek. **Uložená sídla drží svůj výřez** – výřez bez nové položky `mountains` se generuje bit po bitu jako dnes; všechny dosavadní zlaté otisky krajiny a překážek beze změny.
- Mapu v horách nikdo nedostane: žádné umístění, ves syna, stěhování, pochod, výjezd, výprava ani zásilka („Tam nedojde.“).
- Čísla jen v `rules-world.ts` (`WORLD_BORDER`), `rules-skeleton.ts` (`SKELETON`) a `landscape/skeleton/rules-map.ts` (`MOUNTAIN_WALL`) s odkazem na sekci návrhu; změna čísla = i text v návrhu.
- **Nepřidávat pravidla navíc** (paměť „Nepřidávat pravidla navíc“) – žádné nové druhy map, poplatky ani zvláštní chování hor kromě toho, co je v sekci Hranice po horách.
- Před commitem `npm run typecheck`, `npm run lint`, `npm run test`, `npm run format:check`, `npm run check:docs`; úlohy se změnou `world/skeleton` nebo `domain/landscape` i `npm run test:slow`; úlohy webu i `npm run test:e2e` (sériově – paměť „Čekání na e2e port“). Commity Conventional Commits česky.
- Každá úloha zapíše změnu do příslušného `docs/code/*.md` (sekce uvedená v úloze); rozhodnutí v `docs/design/` jako „návrh Clauda“, Martinova slova s datem.
- Šetrně s tokeny: `grep -n`, `sed -n 'a,bp'`, ořezané výstupy; úloha nejvýš ≈ 150 kroků agenta. Subagenti **nemigrují DB ani nespouštějí `db:seed-test-world`** – to dělá koordinátor (Úloha 13).

## Review Focus

1. **Okrajová mapa v rohu kotliny** (hory na dvou sousedních stranách): masiv souvislý přes roh, ves i potok se vejdou, pásmo projde – test v Úloze 10 (výřez `hory-roh`).
2. **Řeka tekoucí na sever** (vtok z jihu, výtok na severu – dřív neexistovala, odtok vedl jen na J, V, Z): generátor postaví koryto a náklon k výtoku, popis světa jde proti proudu i od jihu – testy v Úloze 6 (výřez `sever` v pásmu, `routes.test.ts`).
3. **Brána, jejíž bod stezky k horám je u rohu nebo sdílí stranu s jinou stezkou** (`passEntryTrails` ho vyřadí): průsmyk se postaví jinde losem jako dnes, ale mezera ve stěně u stezky k horám zůstane a stezka do ní vede – test v Úloze 11.
4. **Uložené sídlo bez `mountains` ve výřezu** na políčku, které je teď u hor (vývojová DB `bohemia`): krajina bit po bitu jako dřív (klíč `skeletonKey` beze změny), sídlo se nepřesouvá – test v Úloze 9.
5. **Pochod k okraji mapy přes mezeru ve stěně** (u brány nebo průlomu řeky) a rozkaz přejít na horské políčko: `unreachable`, nikdo za hory nedojde – testy v Úloze 4 (`orderAim`) a 9 (mřížka pochodu).

---

## Rozhodnutí plánu (návrh Clauda)

Technické volby a doplňky, které Martin nerozhodl – Úloha 1 je zapíše do `world-skeleton.md` jako „návrh Clauda“:

1. **Tvar hranice:** hvězdicovitý kolem políčka (0, 0). Poloměr podle směru `r(θ) = 100 + 15 · (2n(θ) − 1)` oříznutý na 85–115 map, `n` = periodický hodnotový šum po obvodu (10 uzlů, druhá oktáva 24 uzlů s váhou 0,3, `fade` jako `biasNoise`), úhel `detAtan2`. Políčko je uvnitř, když `x² + y² ≤ r(θ)²`. Pak: jen 4-souvislá složka s (0, 0), díry zaplnit, zářezy hor jedné mapy zaplnit (políčko mimo vnitřek se 3–4 sousedy uvnitř – doplněno v Úloze 2), odebrat políčka uvnitř s horami na protějších stranách (N i S, nebo E i W) a opakovat do ustálení – bez děr, ostrovů a výběžků jedné mapy (okrajová mapa nikdy nemá hory naproti sobě). Hvězdicovitý tvar zachová řazení bran kolem středu (`compareAround`).
2. **Pás hor:** políčko mimo vnitřek ve 4-vzdálenosti `d` od vnitřku je horské, když `d ≤ w(θ)`, `w = 2 + ⌊4 · m(θ)⌋` (2–5 map), `m` = vlastní periodický šum (8 uzlů). Za horami je „venku“ (cizí země).
3. **Maska jednou na seed:** `Uint8Array` nad obdélníkem vnitřku a hor (0 venku, 1 hory, 2 uvnitř), mezipaměť po seedu světa (strop 8, pak vyprázdnit – jako `gateCache`). `insideWorld(worldSeed, cell)` je čtení z ní.
4. **Odvodnění nad konečnou maskou** – oblast `D` = vnitřek ∪ hory:
   - **Průlomy:** počet `1 + ⌊3u⌋` (1–3) ze seedu, směry `θⱼ = 2π · (u₀ + j/k + (uⱼ − 0,5)/(3k))`; průlom = horské políčko na vnějším kraji pásu (soused venku) s nejmenší úhlovou odchylkou od `θⱼ`, remíza podle klíče. Odtéká ven – do prvního souseda venku v pořadí N, E, S, W.
   - **Výška** = vzdálenost od průlomů Dijkstrou přes `D` s celočíselnou cenou vstupu na políčko: uvnitř `1 + ⌊valleyNoise · costSpread⌋` (hodnotový šum s vlnou `valleyWavelength`), v horách `mountainCost`; remíza (vzdálenost, klíč). Políčko odtéká k sousedovi v `D` s nejnižší (vzdálenost, klíč) – ten je vždy níž, kruh nevznikne. Hory odtékají dovnitř kotliny (vnitřek je levnější), kromě okolí průlomu.
   - **Povodí** = přesně velikost podstromu (sčítá se v pořadí sestupné výšky), bez stropu. Mimo `D` povodí 0 a žádný odtok – řeky zpoza hor nepřitékají.
   - Odtok smí do všech čtyř směrů (`Drain.N` přibude); `upstreamCap`, `lateralShare`, `biasWavelength` zaniknou.
   - Počítá se jednou na seed (≈ 34 000 políček, binární halda) a drží v mezipaměti modulu; `SkeletonCache` zůstane jako držák seedu (`worldSeed`, `base`) – volající se nemění.
   - Prameny v horách jsou dovolené, ne vynucené (Martin: „Mohou pramenit v horách“) – měření jen vypíše, kde prameny leží.
5. **Verze grafu `world: 1` zůstává** – do nasazení se graf mění na místě jako vrstvy krajiny; podle verze se nic nevětví. Zlatý otisk kostry se přepíše a přibude okno přes hranici (průlom i brána).
6. **Stezky:** síť uzlů a spojení beze změny; spojení se roztřídí (`trailConnectionKind`): `inner` – oba uzly i celá cesta uvnitř; `gate` – právě jeden uzel uvnitř: stezka vede od vnitřního uzlu po přechod a o jednu hranu dál do hor (mezera ve stěně), dál nic; `cut` – ostatní, mezi nimi **vnitřní spojení, jehož ohyb vede horami** (otázka 1 – rozhodnuto 9. 12. 2026: zrušit, návrh Clauda z Martinova „Platí to“). `trailEdgeExists`, `trailSides` a `trailPath` vracejí tříděnou síť, syrová síť (`trailEdgeRaw`) zůstane jen pro hledání bran.
7. **Brány** se hledají jako dnes nad maskou (spojení s právě jedním uzlem uvnitř, přechod = poslední mapa uvnitř, posun z brodu dovnitř); `mapsToNext` = počet hraničních políček (vnitřek se sousedem v horách) mezi přechody.
8. **Výřez:** nová volitelná položka `mountains?: readonly MapSide[]` – strany mapy uvnitř, za kterými je horské políčko (pořadí N, E, S, W). Chybí = žádné (výřezy uložené dřív). Suchá mapa u hor má výřez `{ world: 1, rivers: [], trails: [], mountains }` (ne null) a verzi `skeleton: 1`; `isDry` a `seatSlot` dál podle řek a stezek – okrajová mapa bez řeky a stezky je místo `dry`. `skeletonKey` přidá `;m…` jen s položkou.
9. **Stěna k horám** (zóny z výřezu – `mountainWallZones`, čistá funkce, server i prohlížeč): neprůchozí pás `bandCells` od okraje strany k horám (mřížka pochodu: `BASE_STEEP` – vojsko, výjezd, výprava i karavany ve scéně) a stopa masivu `footprintCells`; mezera ± `gapCells` kolem každého bodu řeky a stezky na té straně. Terén: masiv profilem jako průsmyk (`massProfile`, `edgeRiseM` 75–115, `depthCellsPerM` 0,42, vlna podél okraje), v rohu dvou stran maximum obou; v mezeře údolí do úrovně okolí. Ves aspoň `villageEdgeCells` (76 jako u průsmyku) od strany k horám; potok mapy nezačíná ani nekončí na straně k horám. Vesničanů se stěna netýká (za okraj mapy nechodí).
10. **Pásmo srovnatelnosti** měří mapu u hor bez stopy masivu (podíl lesa a úrodná políčka celé mapy – jako u řeky bez koryta a nivy, `riverCorridorMask`), okolí vsi beze změny (otázka 2 – doporučení Clauda).
11. **Brána – masivy průsmyku na straně hor:** průlom u bodu stezky, který vyhoví `passEntryTrails` a leží na straně z `mountains`; když žádný takový není, los jako dnes. Na straně průsmyku stěnu nahradí masivy průsmyku (terén stěny se tam nestaví, zóny výřezu platí dál).
12. **Nákazy bez seedu světa:** stav vsi nese jen `ContagionMap` (seed nákaz) – rámec vln bude kruh `WORLD_BORDER.frameMaps` = 115 (největší poloměr vnitřku): mor vstoupí z bodu na kružnici rámce (na hranici nebo za ní), sarančata od strany rámce, „uvnitř“ = v kruhu rámce (vsi jsou jen uvnitř hranice). Stav vsi se nemění, bez převodu.
13. **Umístění:** `WorldShape` (obdélník + `inside`) místo `radiusMaps`; testy malého plného světa přes `circleShape(r)`.
14. **Pochod a výpravy:** `orderAim` dostane `worldSeed` (`ExpeditionDeps.worldSeed`, předá web `apps/web/lib/journey.ts` a worker `apps/worker/src/main.ts`).
15. **Popis světa:** jen převod na masku; „hranice“ dál tam, kde řeka odtéká ven (průlomem) – stezka ven vede jen branou. Žádné nové texty.
16. **Mapa světa (dev):** hory (políčka), průlomy (značka), obrys hranice (lomená čára po hranách políček vnitřku), brány; velikost výkresu z obdélníku masky; `WORLD_BORDER.radiusMaps` zanikne.

---

## Soubory

| Soubor                                                                                                                          | Odpovědnost                                                   |
| ------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| `packages/game/src/domain/world/rules-world.ts`                                                                                 | `WORLD_BORDER` – tvar hranice, pás hor, rámec nákaz           |
| `packages/game/src/domain/world/skeleton/world-mask.ts` (nový)                                                                  | maska světa, `insideWorld`, `isMountain`, `mountainSides`     |
| `packages/game/src/domain/world/skeleton/hash.ts`                                                                               | nové soli `SKELETON_SALT` (na konec)                          |
| `packages/game/src/domain/world/skeleton/border.ts`                                                                             | obvod a brány nad maskou                                      |
| `packages/game/src/domain/world/skeleton/drainage.ts`, `slice.ts`, `rules-skeleton.ts`                                          | odvodnění nad maskou, výřez se stranami k horám               |
| `packages/game/src/domain/world/skeleton/trails.ts`, `trail-stops.ts`, `trail-mask.ts` (nový)                                   | tříděná síť stezek                                            |
| `packages/game/src/domain/world/placement.ts`, `seat-placement.ts`, `dry-cell.ts`                                               | umístění nad `WorldShape`                                     |
| `packages/game/src/domain/world/caravans/graph.ts`, `flow.ts`, `description/*.ts`                                               | karavany a popis nad maskou                                   |
| `packages/game/src/domain/village/disasters/contagion-waves.ts`                                                                 | rámec vln                                                     |
| `packages/game/src/application/journey-order.ts`, `expedition.ts`, `shipments.ts`, `market.ts`, `step-caravans.ts`              | převod volajících                                             |
| `packages/game/src/domain/landscape/skeleton/types.ts`, `mountain-wall.ts` (nový), `terrain.ts`, `rules-map.ts`                 | výřez `mountains`, zóny a terén stěny                         |
| `packages/game/src/domain/landscape/terrain.ts`, `band.ts`, `premium/relief.ts`                                                 | potok a ves mimo stěnu, pásmo bez stopy masivu, `massProfile` |
| `packages/game/src/domain/war/march-terrain.ts`                                                                                 | neprůchozí pás stěny                                          |
| `packages/game/scripts/measure-skeleton.ts`                                                                                     | měření celého světa (`--world`)                               |
| `apps/web/lib/world-map.ts`, `components/world-map/WorldMapSvg.tsx`, `app/game/world-map/page.tsx`, `app/dev/skeleton/page.tsx` | mapa světa – hory, průlomy, hranice                           |
| `apps/web/scripts/seed-test-world.ts`, `packages/game/scripts/measure-caravans.ts`, `measure-premium-value.ts`                  | převod skriptů                                                |

---

### Úloha 1: Pravidla do návrhu

**Files:**

- Modify: `docs/design/world-skeleton.md` – sekce „Hranice po horách (Martin 9. 12. 2026)“ (doplnit Rozhodnutí plánu 1–16 jako „návrh Clauda“ a odkaz na tento plán), „Řeky – odvodnění po políčkách“ (body 1–5 a tabulka hustot: označit jako stav do 9. 12. 2026 s odkazem na novou sekci; číselné meze doplní Úloha 8), „Kostra jako čistá funkce světa“ (věta o nekonečném světě bez moře), „Hranice světa“ (kruh a „Graf kostry se nemění“ – přeškrtnout s odkazem), tabulka Rozhodnutí (řádek kruhu)
- Modify: `docs/design/markets.md` – Dálkové karavany, bod 10 („Hranice je kruh“) → odkaz na Hranice po horách
- Modify: `docs/design/newcomers.md` – Umístění jen uvnitř hranice (kruh → hranice po horách, horskou mapu nikdo nedostane)
- Modify: `docs/design/disasters.md` – „Měřítko hry“ (100 map → 85–115) a vlna moru / nálet sarančat (Rozhodnutí plánu 12)

- [x] **Step 1:** Zapsat Rozhodnutí plánu 1–16 do `world-skeleton.md` a otázky 1–2 jako „čeká na Martina (doporučení Clauda)“.
- [x] **Step 2:** Upravit `markets.md`, `newcomers.md`, `disasters.md` – jen odkazy a čísla, žádná nová pravidla.
- [x] **Step 3:** `npx prettier --write docs/design/world-skeleton.md docs/design/markets.md docs/design/newcomers.md docs/design/disasters.md && npm run check:docs` – bez chyb; `grep -n "—"` v těch souborech nic nového.
- [x] **Step 4:** Commit `docs(design): hranice po horách – rozhodnutí plánu`.

**Hotovo – odchylky:** otázka 1 (vnitřní stezka přes hory) je v `world-skeleton.md` zapsaná jako rozhodnutá – zrušit (Otevřené otázky 4, návrh Clauda z Martinova „Platí to“ 9. 12. 2026); otázka 2 čeká na Martina (Otevřené otázky 5, doporučení). Rozhodnutí plánu jsou v sekci Hranice po horách – Rozhodnutí plánu (návrh Clauda, 9. 12. 2026). Navíc přeškrtnutá věta „Kostra za hranicí dál existuje… řeky přitékají zvenku“ v Hranice světa a poznámka u brány s ohybem (ruší se) v `world-skeleton.md` i `markets.md`; v `disasters.md` i bod 4 Rozhodnutí plánu nákaz (vlna dobytčího moru z kružnice rámce).

---

### Úloha 2: Maska světa – vnitřek a hory

**Files:**

- Create: `packages/game/src/domain/world/skeleton/world-mask.ts`
- Modify: `packages/game/src/domain/world/rules-world.ts` (`WORLD_BORDER` – nová čísla vedle `radiusMaps`, ten zůstane do Úlohy 12)
- Modify: `packages/game/src/domain/world/skeleton/hash.ts` (soli `borderRadius: 12`, `borderDetail: 13`, `mountainWidth: 14` na konec `SKELETON_SALT`)
- Modify: `packages/game/src/domain/world/skeleton/index.ts` (exporty)
- Test: `packages/game/src/domain/world/skeleton/__tests__/world-mask.test.ts`

**Interfaces:**

- Produces:

```ts
// rules-world.ts
export const WORLD_BORDER = {
  radiusMaps: 100, // jen do Úlohy 12
  radius: { meanMaps: 100, swingMaps: 15, minMaps: 85, maxMaps: 115 },
  radiusKnots: 10,
  detailKnots: 24,
  detailShare: 0.3,
  mountainMaps: [2, 5],
  mountainKnots: 8,
  frameMaps: 115, // rámec nákaz = radius.maxMaps
} as const;

// world-mask.ts
export interface CellRect {
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
}
export interface WorldShape {
  readonly bounds: CellRect; // obdélník vnitřku
  inside(cell: GridCell): boolean;
}
export interface WorldMask extends WorldShape {
  readonly worldSeed: number;
  readonly outer: CellRect; // obdélník vnitřku i hor
  readonly insideCount: number;
  mountain(cell: GridCell): boolean;
}
export function worldMask(worldSeed: number): WorldMask; // mezipaměť po seedu, strop 8
export function worldShape(worldSeed: number): WorldShape; // = worldMask
export function isMountain(worldSeed: number, cell: GridCell): boolean;
export function worldBounds(worldSeed: number): CellRect;
/** Strany mapy uvnitř, za kterými je horské políčko (N, E, S, W); mimo vnitřek []. */
export function mountainSides(worldSeed: number, cell: GridCell): MapSide[];
/** Poloměr hranice ve směru `angle` (radiány) před oříznutím na celá políčka – pro testy a mapu. */
export function borderRadiusAt(worldSeed: number, angle: number): number;
/** Kruh `x² + y² ≤ r²` – malý plný svět v testech umístění. */
export function circleShape(radiusMaps: number): WorldShape;
```

- [x] **Step 1: Failing testy** (`world-mask.test.ts`, seedy `[1, 2, 3, 500_001, 20_270_101]`):

```ts
it('uvnitř 29 000–33 000 map, (0, 0) uvnitř', …) // expect(m.insideCount).toBeGreaterThanOrEqual(29_000) a ≤ 33_000
it('poloměr 85–115: políčko ve vzdálenosti ≤ 84 uvnitř, ≥ 116 ne', …) // přes celý obdélník outer
it('vnitřek 4-souvislý a bez děr', …) // BFS z (0,0) přes inside = insideCount; BFS venku od rámu outer + 1 pokryje vše mimo vnitřek
it('žádná mapa uvnitř nemá hory naproti sobě', …) // mountainSides nikdy neobsahuje N+S ani E+W
it('každý soused vnitřku mimo vnitřek je hora; hora je 1–5 map od vnitřku', …)
it('pás hor široký 2–5: z každé hraniční mapy ven aspoň 2 horská políčka po sobě', …) // paprsek kolmo od hranice ve směru strany
it('výsledek nezávisí na pořadí dotazů (čerstvý modul, jiné pořadí seedů)', …) // vi.resetModules
```

- [x] **Step 2:** `npx vitest run packages/game/src/domain/world/skeleton/__tests__/world-mask.test.ts` – FAIL (modul neexistuje).
- [x] **Step 3:** Implementovat `world-mask.ts` podle Rozhodnutí plánu 1–3. Šum po obvodu: `t = detAtan2(y, x) / 2π` posunuté do `[0, 1)`, uzel `k = ⌊t · K⌋`, hodnoty `cellUnit(base, salt, k mod K, 0)`, `fade` mezi uzly. Obdélník výpočtu `±(maxMaps + 6)`.
- [x] **Step 4:** Test PASS; `npm run lint` (det-math pravidla v `world/skeleton/**`).
- [x] **Step 5:** `docs/code/world.md` – Kostra světa: nová podsekce „Maska světa“ (API, mezipaměť, čísla).
- [x] **Step 6:** Commit `feat(game): maska světa – vnitřek a pás hor`.

**Hotovo – odchylky:** (1) Úklid tvaru dostal navíc **zaplnění zářezů hor jedné mapy** (`fillNotches` – políčko mimo vnitřek se 3–4 sousedy uvnitř): na 400 seedech se 4× objevila horská mapa s vnitřkem na protějších stranách a test „aspoň 2 horská políčka po sobě“ by na ní padl; Rozhodnutí plánu 1 doplněno. Ustálení má pojistku 64 kol (nad ní výjimka – chyba pravidla). (2) Šum poloměru `n = (1 − detailShare) · n₁ + detailShare · n₂` (vážený průměr, takže `r` je v 85–115 i bez oříznutí). (3) `insideWorld(worldSeed, cell)` zatím nevzniká – `insideWorld` v `border.ts` (kruh) zůstává do Úlohy 4, maska ho nenahrazuje dřív, než volající přejdou. (4) Navíc test obdélníků (`outer` obsahuje `bounds`, `worldShape` = maska) a `circleShape`. Změřeno: seed 500 001 – 31 401 map uvnitř, hraniční mapy 88–112 map od středu, pás hor v 72 výsečích 2/3/4/5 map = 38/24/4/6; seed 20 270 101 – 30 392 map, 89–109 map, pás 3/7/42/20; 400 seedů – 5–95 % uvnitř 29 600–33 600 (krajní 27 900–35 700, 12 % seedů mimo 29 000–33 000; testované seedy v mezích). Výpočet masky 10–40 ms.

---

### Úloha 3: Umístění nad maskou

**Files:**

- Modify: `packages/game/src/domain/world/placement.ts` (`placeCluster`, `freeCellsByRing`, `placeNewPlayer`, `farthestOffsets`, `coveringRadius`, `ringDistanceField`, `squaredDistanceField`)
- Modify: `packages/game/src/domain/world/seat-placement.ts` (`SeatPlacementInput.radiusMaps` → `world`)
- Modify: `packages/game/src/application/newcomers.ts:414`, `application/world-seat.ts:153` (předat `worldShape(worldSeed)`)
- Test: `packages/game/src/domain/world/__tests__/placement*.test.ts`, `seat-placement*.test.ts` (dnešní `radiusMaps` → `circleShape(r)`)

**Interfaces:**

- Consumes: `WorldShape`, `worldShape`, `circleShape` (Úloha 2).
- Produces: poslední parametr `radiusMaps: number = WORLD_BORDER.radiusMaps` se mění na povinný `world: WorldShape` v `placeCluster`, `freeCellsByRing`, `placeNewPlayer`, `farthestOffsets`; `SeatPlacementInput.world: WorldShape` (povinné). Pole vzdáleností a hledání „nejdál“ běží přes `world.bounds` místo `±radiusMaps`.

- [x] **Step 1: Failing test** – `placement.test.ts`: `it('nezávislý nováček na nepravidelném světě jen uvnitř – farthestOffsets nevrátí horu', …)` s `worldShape(1)`: každý vrácený posun `worldMask(1).inside(c)` a žádný `isMountain(1, c)`.
- [x] **Step 2:** Spustit – FAIL (typ parametru).
- [x] **Step 3:** Převést signatury a volající; stávající testy přepsat z `radiusMaps` na `circleShape(r)` – výsledky se nesmí změnit (kruh dává stejné buňky).
- [x] **Step 4:** `npx vitest run packages/game/src/domain/world packages/game/src/application` – PASS; `npm run typecheck`.
- [x] **Step 5:** `docs/code/world.md` – Mřížka a umístění: `WorldShape` místo poloměru.
- [x] **Step 6:** Commit `refactor(game): umístění nad tvarem světa místo poloměru`.

**Hotovo – odchylky:** (1) Tvar světa pro sídla a vsi hráčů dává jediná funkce **`seatWorld(worldSeed)`** (`placement.ts`, dnes `= worldShape(worldSeed)` – okrajová mapa pod horami jako každá jiná podle doporučení otázky 5); jiná Martinova odpověď změní jen ji. Do `placeSeat` a `placeCluster` ji nese `SeatSkeleton.world` (`seatSkeleton` ve `world-seat.ts`), takže `newcomers.ts` i `world-seat.ts` volají `worldShape` nepřímo. (2) `placeCluster(…, cellOk, world)` – `cellOk` je `… | undefined` místo volitelného (povinný parametr za ním). (3) `placeNewcomer` bez seedu světa (testy jednání bez kostry) bere `circleShape(WORLD_BORDER.frameMaps)` – nezávisle na `radiusMaps`, který zanikne v Úloze 12. (4) Pole vzdáleností (`ringDistanceField`, `squaredDistanceField`) běží nad obecným obdélníkem `bounds` (nesouměrný kolem středu), `coveringRadius` = Čebyšev od cíle k nejvzdálenějšímu rohu `bounds` (pro kruh totéž co dřív). Navíc testy: shoda svobodného s hrubou silou i na masce seedu 1 (vsi i za hranicí; `placeClusterFarthestReference` bere `WorldShape`), pozvaný k pánovi na hraniční mapě dostane mapu uvnitř, druhý svobodný jde na okrajovou mapu pod horami (`mountainSides` neprázdné), `seatWorld(1) = worldShape(1)`. Stávající testy přepsané na `circleShape(100)` / `circleShape(r)` – výsledky beze změny (i `newcomers.test.ts` se seedem 4242); `measure-placement.ts` převedený.

---

### Úloha 4: Hranice = maska – brány a volající

**Files:**

- Modify: `packages/game/src/domain/world/skeleton/border.ts` (`insideWorld` smazat odtud, `borderRing(worldSeed)` z masky, `gateOf`, `computeGates` – dosah z `worldBounds`)
- Modify: `packages/game/src/domain/world/skeleton/world-mask.ts` (`insideWorld(worldSeed, cell)`), `skeleton/index.ts`
- Modify (převod `insideWorld(cell)` → `insideWorld(worldSeed, cell)`): `skeleton/trail-detour.ts`, `dry-cell.ts`, `caravans/graph.ts` (dosah bloků z `worldBounds`), `caravans/flow.ts`, `description/features.ts`, `routes.ts`, `report.ts`, `describe.ts`, `application/step-caravans.ts`, `shipments.ts`, `market.ts`
- Modify: `packages/game/src/application/journey-order.ts` (`orderAim` + `worldSeed`), `application/expedition.ts` (`ExpeditionDeps.worldSeed`), `apps/web/lib/journey.ts`, `apps/worker/src/main.ts`
- Modify: `apps/web/lib/world-map.ts` (smyčky přes `worldBounds`, filtr `insideWorld(seed, ·)` – kresba kruhu zůstane do Úlohy 12), `apps/web/scripts/seed-test-world.ts`, `packages/game/scripts/measure-caravans.ts`, `measure-premium-value.ts` (rozsah z `worldBounds`)
- Test: `skeleton/__tests__/border.test.ts`, `application/__tests__/journey-order*.test.ts` (nebo testy `expedition`), testy popisu a karavan

**Interfaces:**

- Consumes: `worldMask`, `worldBounds` (Úloha 2).
- Produces:

```ts
export function insideWorld(worldSeed: number, cell: GridCell): boolean; // world-mask.ts, re-export ze skeleton/index.ts
export function orderAim(
  order,
  from,
  fromPos,
  gridOf,
  worldSeed: number,
): GridCell | null | OrderFault; // nový poslední parametr
// ExpeditionDeps.worldSeed: number (povinné)
// BorderGate beze změny tvaru; borderGates(worldSeed) / isBorderGate beze změny signatur
```

- [x] **Step 1: Failing testy** (`border.test.ts` – přepsat sekci `insideWorld` a doplnit):

```ts
it('insideWorld(seed, cell) = worldMask(seed).inside(cell); hora ani venku uvnitř nejsou', …)
it('přechod brány je hraniční mapa – soused ve směru stezky je hora', …) // isMountain(seed, path[exit])
it('pořadí kolem hranice proti směru hodin, Σ mapsToNext = počet hraničních map', …) // seedy 1, 500_001
```

a v testu `orderAim`: `it('přejít na horské políčko = unreachable', …)` (najít `c` s `isMountain(seed, c)` a soused uvnitř).

- [x] **Step 2:** Spustit – FAIL.
- [x] **Step 3:** Převést `border.ts` (obvod = vnitřek se 4-sousedem mimo vnitřek, řazení `compareAround`, mezipaměť po seedu) a všechny volající. `step-caravans.ts` a `flow.ts` mají `worldSeed` po ruce; popis bere `worldSeed` z parametrů funkcí.
- [x] **Step 4:** `npm run typecheck && npm run test` – PASS (testy popisu, karavan a umístění přepsat jen tam, kde čekaly kruh; vypsat v commitu, které).
- [x] **Step 5:** `grep -rn "insideWorld(" packages apps --include=*.ts --include=*.tsx | grep -v node_modules` – každé volání má seed (kromě kopie v `contagion-waves.ts` – Úloha 5).
- [x] **Step 6:** `docs/code/world.md` (Kostra světa – hranice a brány), `docs/code/journey.md` (rozkazy – za hory nikdo), `docs/code/village-trade.md` (karavany – brány nad maskou).
- [x] **Step 7:** Commit `feat(game): hranice světa podle masky hor`.

**Hotovo – odchylky:** (1) `insideWorld(worldSeed, cell)` je v `world-mask.ts` (re-export
ze `skeleton/index.ts`); navíc `insideWorldOrFrame(worldSeed?, cell)` – zásilky (`ShipmentDeps`) a trh
(`MarketDeps`) mají seed světa volitelný (testy jádra), bez něj kruh rámce `frameMaps` jako
`placeNewcomer` (Úloha 3). `gateOf` a `borderRing` berou masku, obvod se už neukládá zvlášť (jen
s branami). (2) Seed navíc dostaly `nearestCellAround(worldSeed, …)` (`dry-cell.ts`),
`surroundingCells(worldSeed, cells)` (`report.ts`) a `placesOf`/`leavesWorld` v `describe.ts`.
(3) **`cellsToward(from, to)` seed nedostal a nic nevynechává** – vnitřek hranice po horách není
konvexní, úsečka mezi dvěma vsemi může vést přes horu v zálivu a vynechání by roztrhlo mapy cesty
(`routeMaps` – mýta, hlídky, objížďky po indexech); s kruhem filtr mezi mapami uvnitř nic neubral.
Zprávy o mapách za hranicí vynechá `recordTripReports` (`insideWorld` se seedem, bez seedu nic).
(4) **Oprava ztráty dílu karavany:** otočená karavana projede ves cestou tam i zpět a zastaví v ní
podruhé, ale zápis `merchants-arrive` měl stejný `ref` – druhý díl se ve schránce zahodil, měšec ho
odečetl (test „víc vsí a opakovaný krok“ na nových branách seedu 2). `ref` příjezdu kupců nese
i den (návrh Clauda; mýto a otočení beze změny). (5) Testy kolem bran přepsané na nová políčka:
`route.test` – brána na mapě jiné brány (seed 3, brány 3 a 4 na (86, 73)) se v testu mýta brány
přeskočí; `step-caravans` „mýto 15“ – `tollTurnCase` dostal `maxTurnAt` (první případ seedu 1 se
teď otáčí až za 35); `flow.test` – vnitřní spojení s ohybem přes hory (seed 1) má na horách tok
null; `trail-detour`, `features`, `report`, `shipments`, `border-placement` – hora východně od
středu místo (101, 0). `ExpeditionDeps.worldSeed` v testech výprav (seed 1) včetně
`journey-view.test.ts` (jeden řádek; souběžná větev plenění rebasovaná). (6) Brány (maska): seed
500 001 – 29, 20 270 101 – 33 (1, 2, 3: 33, 27, 33; s kruhem 25, 29 a 30, 28, 32); obvod 561–598
hraničních map, `mapsToNext` medián 16–21; vnitřní spojení s ohybem přes hory jen seedy 1 a 3 (po
jednom – zruší Úloha 7). (7) **Nedořešeno – `caravans-years` (test:slow) padá:** karavana
`caravan:521:14` se 19. den u mýta T (15) otočí, ačkoli test spočítá objížďku dražší o 19,25 –
měšec 3 358 mincí, mor nezná, navštívená jen S; rozdíl mezi rozhodnutím kroku (`decideAtToll`
s pohledem `viewOf`) a výpočtem testu (`turnLimit` – `freeView`) je potřeba dohledat (nové brány
seedu 1 změnily cesty karavan kolem T).

---

### Úloha 5: Nákazy – rámec hranice

**Files:**

- Modify: `packages/game/src/domain/village/disasters/contagion-waves.ts` (`R` → `WORLD_BORDER.frameMaps`, `insideWorld` → `insideFrame`)
- Test: `packages/game/src/domain/village/disasters/__tests__/contagion-waves*.test.ts`

**Interfaces:**

- Consumes: `WORLD_BORDER.frameMaps` (Úloha 2).
- Produces: žádné nové API; `contagionMapAt`, vlny a nálety beze změny signatur.

- [x] **Step 1: Failing test** – `it('vesnice 112 map od středu na severu – sarančata k ní doletí po startu, ne před ním', …)`: pro roj ze strany `N` a buňku `{ x: 0, y: 112 }` den příletu ≥ `swarm.start` (dnes `R − y` < 0).
- [x] **Step 2:** Spustit – FAIL.
- [x] **Step 3:** Rámec podle Rozhodnutí plánu 12 (`WORLD_SPAN_MAPS = 2 · frameMaps`, `borderCell` na kružnici rámce).
- [x] **Step 4:** `npx vitest run packages/game/src/domain/village/disasters` a `npm run test:slow` (testy `contagion-years`, `locusts-years`) – PASS. Když test četnosti moru vypadne z 1 : 27 – 1 : 60 (disasters.md, bod 4), upravit četnost v `rules-contagion.ts` a text v návrhu.
- [x] **Step 5:** `docs/code/village-contagion.md` – Vlny: rámec hranice.
- [x] **Step 6:** Commit `fix(game): vlny nákaz v rámci nepravidelné hranice`.

**Hotovo – odchylky:** (1) Step 1 dnes neselhal na `R − y` < 0, ale tím, že políčko 112 map od středu bylo za kruhem 100 a roj na něj nikdy nesedl – test proto chce aspoň jedno sednutí a každé ≥ `swarm.start`. (2) Vzorová políčka testu četnosti z 1 : 27 – 1 : 60 nevypadla, ale **průměr 1 : 40 ± 10 %** (Martinův cíl `mapYears`) vyšel s rámcem 115 map ≈ 1 : 50 – z kružnice rámce do vnitřku dosáhne méně vln. Průměr se nově počítá přes vnitřek hranice po horách tří světů (`maskCoverage` – maska seedů 1, 500 001, 20 270 101; dřív kruh 100) a `wavesPerYear` 0,0711 → **0,0868** (návrh Clauda, doladěno testem; vychází 1 : 40,0–40,2, střed ≈ 1 : 38, hranice 100 map ≈ 1 : 41, okraj rámce ≈ 1 : 44); text v `rules-contagion.ts`, disasters.md (Rozhodnutí plánu nákaz, bod 4) a village-contagion.md. (3) Test „vlny místní i přes celý svět“ – největší poloměr 220 nedosáhne `2 · frameMaps` = 230, proto `radius ≥ frameMaps + radius.meanMaps` (z rámce přes střed k průměrné hranici naproti); vzorová polovina rámce `⌊115/2⌋` = 57. (4) Stav vsi beze změny a bez převodu, zlatý otisk vsi (`village-golden-long`, bez mapy nákaz) beze změny; vlny pro konkrétní vsi se ale mění (jiný vstup, víc vln za rok).

---

### Úloha 6: Odvodnění nad maskou

**Files:**

- Modify: `packages/game/src/domain/world/skeleton/drainage.ts` (přepis: `Drain` s `N`, `worldDrainage(worldSeed)`, `drainOf`, `drainTargetOf`, `upstreamOf`, `riverWidthM`; `SkeletonCache` bez map `drain`/`upstream`)
- Modify: `packages/game/src/domain/world/skeleton/rules-skeleton.ts` (`SKELETON.river`), `hash.ts` (soli `outlets: 15`, `valley: 16`)
- Modify: `packages/game/src/domain/world/skeleton/slice.ts` (`UPSTREAM_NEIGHBOURS` → všichni čtyři sousedé), `river-path.ts`, `description/routes.ts` (tabulka proti proudu s `['S', Drain.N]`), `description/features.ts` (`downstream` null mimo vnitřek)
- Modify: `apps/web/lib/world-map.ts` (`drainTarget` může vrátit null)
- Test: `skeleton/__tests__/drainage.test.ts` (přepis), `slice.test.ts`, `golden.test.ts` (přepsat otisk), `description/__tests__/routes*.test.ts`, `landscape/skeleton/__tests__/skeleton-band.ts` (výřez `sever`), `skeleton-band-river.test.ts`

**Interfaces:**

- Consumes: `worldMask` (Úloha 2).
- Produces:

```ts
export const Drain = { S: 0, E: 1, W: 2, N: 3 } as const;
export interface WorldDrainage {
  readonly outlets: readonly GridCell[]; // průlomy (horská políčka, odtékají ven)
  drain(cell: GridCell): GridCell | null; // null mimo D
  upstream(cell: GridCell): number; // 0 mimo D
  height(cell: GridCell): number; // vzdálenost od průlomu (pro testy a mapu); −1 mimo D
}
export function worldDrainage(worldSeed: number): WorldDrainage; // mezipaměť po seedu, strop 8
export function drainTargetOf(ctx: SkeletonCache, x: number, y: number): GridCell | null;
export function drainTarget(worldSeed: number, cell: GridCell): GridCell | null;
export function upstreamOf(ctx: SkeletonCache, x: number, y: number): number; // přesně, bez stropu
// SKELETON.river = { outlets: [1, 3], valleyWavelength: 12, costSpread: 6, mountainCost: 30,
//   minUpstream: 150, widths: [[150, 25], [260, 30], [480, 35], [1100, 40], [3500, 45]] }
//   – výchozí odhad, doladí Úloha 8
```

- [x] **Step 1: Failing testy** (`drainage.test.ts`, seedy `[1, 2, 500_001]`):

```ts
it('každé políčko D odtéká do souseda v D, jen průlom ven (soused venku)', …)
it('bez kruhu: z každého políčka D se po odtoku dojde k průlomu do |D| kroků', …)
it('povodí = velikost podstromu', …) // 300 políček ze seedu: naivní BFS proti proudu přes drain = upstream
it('1–3 průlomy na 20 seedech, každý na vnějším kraji hor', …)
it('mimo D žádný odtok ani povodí, do D nic nepřitéká zvenku', …)
it('hory odtékají dovnitř: horské políčko mimo okolí průlomu (> 6 map) odtéká k vnitřku nebo k hoře blíž vnitřku', …)
it('výsledek nezávisí na pořadí dotazů (čerstvý modul)', …)
```

`slice.test.ts`: `it('sousedé v D mají na společné hraně stejný bod řeky – i vtok z jihu a výtok na sever', …)`. `routes.test.ts`: `it('cesta proti proudu jde i přítokem od jihu', …)`. `skeleton-band.ts`: výřez `sever: slice(port('S', 60, 35, 'in'), port('N', 70, 35, 'out'))` do `describeSkeletonBands(['rovně', 'ohyb', 'sever'])`.

- [x] **Step 2:** Spustit – FAIL.
- [x] **Step 3:** Přepsat odvodnění podle Rozhodnutí plánu 4 (Dijkstra s binární haldou nad indexy obdélníku `outer`, celočíselné ceny, remíza podle indexu; povodí sčítáním v pořadí sestupné výšky). `valleyNoise` jako dnešní `biasNoise` se solí `valley`.
- [x] **Step 4:** Přepsat zlatý otisk kostry (`golden.test.ts`, okno 32 × 32 beze změny rozměru) – jen po zelených testech výš; v commitu napsat proč.
- [x] **Step 5:** `npm run test` a `npm run test:slow` (pásmo `sever` ≥ 95 % do `MAX_ATTEMPTS`) – PASS. Když `sever` neprojde, oprava v generátoru (`tiltTowardOutflow`, `planRiverCourses`) patří sem.
- [x] **Step 6:** `docs/code/world.md` – Kostra světa: odvodnění nad maskou; `docs/code/landscape.md` – Kostra světa na mapě: řeka může téct na sever.
- [x] **Step 7:** Commit `feat(game): řeky tečou kotlinou k průlomům v horách`.

**Hotovo – odchylky:** (1) Remíza odtoku (stejná výška sousedů) podle **hashe políčka** (sůl
`drain`, volná po dosavadním odvodnění) místo indexu – remíza indexem by na rovinách se stejnou
cenou vedla všechny řeky napřed na jih a pak na západ; halda Dijkstry má remízu indexem (výšky na
ní nezávisí). Soli `calm` a `bias` zůstávají nepoužité. (2) Výchozí `minUpstream` **60** a `widths`
60/85/120/210/500 → 25–45 m místo 150/…: se 150 tekla řeka jen ≈ 6 % map uvnitř; s 60 teče
10,6–11,3 % (seedy 1, 2, 3, 500 001, 20 270 101), šířky 25–40 m po 14–21 % map s řekou, 45 m
26–34 % – Úloha 8 doladí; čísla i v `world-skeleton.md` (Řeky – stav). (3) Test „hory odtékají
dovnitř“ bere okolí průlomu **12 map** (2 · největší šířka pásu + 2) místo 6 – hřebenem k průlomu je
levněji než přes kotlinu, dokud je průlom blíž než cesta dovnitř a zpět ven (seed 1: dvě horská
políčka 7–8 map od průlomu). (4) `features.ts` – `downstream` přes `worldMask(seed).inside`
a `routes.ts` – cesta po řece končí `border` na kraji vnitřku masky (řeka odtéká do hor
k průlomu); `inside`, stezky a ostatní `insideWorld` zůstávají na kruhu do Úlohy 4. (5) Mapa venku
za průlomem má ve výřezu vtok řeky (hrana s průlomem shodná z obou stran), jinak mimo D žádná řeka.
(6) Fixtury testů se seedy přepsané na nová políčka: soutoky (`features`, `routes`), řeka do hor
(`describe`, `routes`, `features`), `sonCellNear` (`dry-cell` – řeka (−1, 11) se stezkami (0, 11)
a (0, 10), řeka se stezkou (9, 17)), svět 106 – řeka (0, 3) (`route-floods`, `report`);
`stream-fords` – stezka smí řeku kostry přejít jinde, jen ne na mapě path[1]. Aplikační testy: `new-village`, `cell-landscape` (seed 1 – řeka u domova (−3, 9), domov (−3, 8), skupina stezek jako v `dry-cell`), `leave-village`, `settle-steward-departures`, `dynasty-for-village` (seed 4242 – ves syna na jih (0, −1), na sever i západ teď teče řeka), `nearby`, `domain-food` (seed 4242 – řeka (1, −1) → (1, −2)), `market` (svět 106 → 13 pro člun, 117 pro povodeň na cestě), `caravans-years` (T (−51, 6) na brodu
spojení −3,0,E, S (−50, 6), V beze změny, seed povodní 151). **Kontrola měšce v `caravans-years`**
porovnávala svět se vsemi se světem karavan bez vyúčtování (bez zisku zastávek v plánu) – to platí
jen náhodou: zisk zastávek T a S (`caravanStopGain`, v prvních týdnech ≈ 20 mincí) zdraží objížďku
karavaně, která T a S ještě nenavštívila, a karavana se u mýta smí rozhodnout jinak (počítá náklady
i zisky – markets.md, Zisk karavany); se starou T prošla díky rezervě otočené karavany, s novou
spadla. Kontrolní svět teď dostává po dnech tytéž mapy jako hlavní běh, jen vyúčtování přepsané na
cizí kupce (`foreignLedgers` – zisk zastávek i ceny stejné, žádná karavana nic nevyúčtuje) a porovnává
se bez měšců, nákladu a dílů – včetně zisku v plánu (návrh Clauda, technika testu, ne pravidlo
hry). Hustota řek
v `slice.test.ts` – podíl uvnitř masky 10–12 % (dřív okno 200 × 200). Navíc test `riverPath` za
průlomem (sled končí venku). Změřeno (5 seedů): průlomy 3, 3, 1, 3, 3 (povodí průlomů 7 500–34 600),
prameny 171–193, všechny uvnitř (v horách 0), horských map s řekou (soutěska průlomu) 8–15; rovně
tekoucí řeka 64–69 % map s řekou (nad ≈ 60 % – podnět pro Úlohu 8; `costSpread` 6–12
a `valleyWavelength` 6–24 dávají 64–73 %). Čas: maska 8–45 ms, odvodnění 13–68 ms na seed (jednou,
mezipaměť), výřez pak ≈ 2 µs (31 000 výřezů vnitřku 50–100 ms). Zlatý otisk: v okně 32 × 32 změnilo
řeky 166 z 1024 map (100 → 76 map s řekou); proti starému výřezu se strany stezek nezměnily, body
stezek jen na stranách s bodem řeky a místo sídla jen na mapách se změněnou řekou. Pásmo `sever`
prošlo (≥ 95 % z 300 seedů).

---

### Úloha 7: Stezky jen uvnitř a branami

**Files:**

- Create: `packages/game/src/domain/world/skeleton/trail-mask.ts`
- Modify: `skeleton/trails.ts` (`trailEdgeExists` → `trailEdgeRaw`, `trailSides` → `trailSidesRaw`), `trail-stops.ts` (`trailPathRaw` = dnešní `trailPath` nad syrovou sítí; `trailPath` = null u `cut`, jinak syrová cesta; `trailStops` jen v ponechané části brány), `border.ts` (`computeGates` přes `trailEdgeRaw` a `trailPathRaw`), `skeleton/index.ts`
- Modify: `caravans/graph.ts` (hrany jen `inner` a `gate`), `apps/web/lib/world-map.ts` (kreslit ponechanou část)
- Test: `skeleton/__tests__/trail-mask.test.ts`, `trails.test.ts`, `border.test.ts`, `caravans/__tests__/graph*.test.ts`

**Interfaces:**

- Consumes: `insideWorld`, `isMountain` (Úlohy 2, 4), `trailPath` raw.
- Produces:

```ts
export type TrailConnectionKind = 'inner' | 'gate' | 'cut';
export function trailConnectionKind(
  worldSeed: number,
  connection: TrailConnection,
): TrailConnectionKind;
/** Políčka spojení, kudy stezka vede (pořadí jako syrová cesta): inner celá, gate od vnitřního uzlu po první horské políčko, cut []. */
export function keptTrailPath(worldSeed: number, connection: TrailConnection): readonly GridCell[];
export function trailEdgeExists(worldSeed: number, block: GridCell, dir: 'E' | 'N'): boolean; // syrové && kind !== 'cut'
export function trailSides(worldSeed: number, cell: GridCell): MapSide[]; // strany ponechaných hran
export function trailEdgeRaw(worldSeed: number, block: GridCell, dir: 'E' | 'N'): boolean; // jen border.ts a trail-mask.ts
export function trailPathRaw(worldSeed: number, connection: TrailConnection): GridCell[] | null; // trail-stops.ts, bez kruhové závislosti na trail-mask.ts
```

- [x] **Step 1: Failing testy** (`trail-mask.test.ts`, seedy `[1, 500_001]`):

```ts
it('vnitřní spojení s ohybem přes hory je cut – žádná mapa uvnitř z něj nemá stezku', …)
it('u brány vede stezka od vnitřního uzlu přes přechod do první hory a dál ne', …) // trailSides(přechod) obsahuje stranu k hoře; mapa uvnitř za horami (návrat cesty) stranu nemá
it('stezka uvnitř nevede k horám jinde než u brány', …) // pro každou mapu uvnitř: strana z trailSides směřující na horu ⇒ mapa je přechod brány
it('sousedé mají na společné hraně stejnou stezku (tříděná síť)', …)
it('výsledek nezávisí na pořadí dotazů', …)
```

`graph.test.ts`: `it('graf karavan nemá hranu cut', …)`.

- [x] **Step 2:** Spustit – FAIL.
- [x] **Step 3:** Implementovat podle Rozhodnutí plánu 6 (třída spojení v mezipaměti po seedu – `Map<string, TrailConnectionKind>` s klíčem `x,y,dir`, strop jako `gateCache`). `trailSides` čte spojení ve 3 × 3 blocích jako dnes a stranu bere jen z ponechaných hran.
- [x] **Step 4:** `npm run test` – PASS; okno zlatého otisku kostry u středu se nesmí změnit (jen vnitřní spojení) – když ano, zjistit proč, nepřepisovat naslepo.
- [x] **Step 5:** `docs/code/world.md` – Kostra světa: tříděná síť stezek; `docs/code/village-trade.md` – zastávky kupců a karavany jen po ponechaných stezkách.
- [x] **Step 6:** Commit `feat(game): stezky opouštějí svět jen branami`.

**Hotovo – odchylky:** (1) `trailPathRaw` a typ `TrailConnection` jsou v `trails.ts` (syrová síť),
ne v `trail-stops.ts` – `trail-mask.ts` čte jen `trails.ts` a masku, `trail-stops.ts` (`trailPath`,
`trailStops`) čte `trail-mask.ts`, takže kruhová závislost nevznikne; `TrailConnection` se
z `trail-stops.ts` dál re-exportuje. (2) Mezipaměť drží po seedu (strop 64) jen ponechaná spojení –
druh, syrovou cestu, ponechaný rozsah indexů a jeho obdélník; spočítají se najednou pro bloky kolem
obdélníku vnitřku a o blok na západ a jih (jako `computeGates`), spojení jinde je `cut` (žádný uzel
uvnitř). `trailConnectionKind` dá `cut` i spojení, které syrová síť nemá. (3) `trailSides` bere
strany k předchozí a další mapě ponechané části (ne úseky) – u vnitřního spojení totéž co syrová
síť (ověřeno: jinou stranu mají jen uzly zrušeného spojení). (4) `trailPath` u brány vrací celou
syrovou cestu (karavany jedou po jejích indexech – `outsideIndex` = první hora); `trailStops` jen
z ponechané části, `index` a `length` na celé cestě. (5) Tříděnou síť čtou navíc objížďka stezky
(`trail-detour.ts` – zrušené spojení objížďkou není) a mapa světa (dev) kreslí `keptTrailPath`
(brána končí na první hoře; brody z indexů `trailPath`). (6) Stezku kromě zrušeného vnitřního
spojení ztratí i mapy uvnitř, kam se cesta brány za první horou vrátí, a mapy uvnitř na spojení
s oběma uzly venku (obojí `cut`/za první horou podle Rozhodnutí 6). **Změřeno** (seedy 1, 2, 3,
500 001, 20 270 101): vnitřních spojení 95, 99, 101, 97, 95, bran 33, 27, 33, 29, 33; zrušené
vnitřní spojení s ohybem přes hory jen seedy 1 (`4,-1,N`, 5 map v horách) a 3 (`1,4,E`, 1 mapa) –
po 19 mapách uvnitř bez stezky; návrat cesty brány 13, 11, 12, 0, 12 map, spojení venku přes
vnitřek seed 1: 3 mapy; celkem bez stezky 35, 11, 31, 0, 12 map (se stezkou zůstalo uvnitř
2 536, 2 607, 2 685, 2 608, 2 614). (7) **Zlatý otisk kostry beze změny** (okno 32 × 32 u středu – zrušené mapy leží u hor).
(8) Testy: `border.test` a `trails.test` (pravděpodobnost spojení, hustota v okně 200 × 200, které
sahá za hory) čtou syrovou síť (`trailEdgeRaw`, `trailPathRaw`, `trailSidesRaw`); `flow.test` –
mapy kusů grafu karavan jsou všechny uvnitř (dřív výjimka pro ohyb přes hory seedu 1);
`world-map.test` – stezka brány smí končit na první hoře. `caravans-years`
a `market-merchants-years` (seed 1) prošly beze změny čísel – zrušené spojení `4,-1,N` ani návrat
brány `-3,4,E` trasy karavan kolem T, S a V ani zastávky (−10, 0) nemění. Pásma prémie na kostře
(`skeleton-trail-band`, `skeleton-meander-spur*-band`) a `steward-slow` (po kouscích, 10 let) při
zátěži stroje 130–160 dvakrát padla jen na vlastní timeout testu (900 s, 120 s) – výřezy pásem jsou
ruční a správce kostru nečte, tříděná síť se jich netýká; pustit znovu na volném stroji.

---

### Úloha 8: Měření a doladění kostry

**Files:**

- Modify: `packages/game/scripts/measure-skeleton.ts` (režim `--world`)
- Modify: `packages/game/src/domain/world/skeleton/rules-skeleton.ts` (`minUpstream`, `widths`, případně `costSpread`, `valleyWavelength`, `mountainCost`)
- Modify: `skeleton/__tests__/golden.test.ts` (přepsat otisk po doladění + nový otisk okna přes hranici)
- Modify: `docs/design/world-skeleton.md` – nová podsekce „Výsledky měření hranice“ pod Hranice po horách; čísla řek v sekci Řeky

- [x] **Step 1:** `measure-skeleton.ts --world --seeds 1,2,3,500001,20270101` vypíše na seed: počet map uvnitř a hor, nejmenší a největší poloměr vnitřku, počet průlomů, podíl map s řekou **uvnitř**, rozdělení šířek 25–45 m (podíl z map s řekou), počet pramenů uvnitř / v horách a jejich vzdálenost od hor (medián), počet bran a min / max `mapsToNext`, počet spojení `cut`, podíl map uvnitř se stezkou, čas `worldMask` + `worldDrainage` (ms).
- [x] **Step 2:** Doladit `SKELETON.river`: podíl map s řekou uvnitř **10–12 %** na všech pěti seedech; šířky 25–40 m po ≈ 17 % a 45 m ≈ 30 % map s řekou (rozdělení jako dnes); průlomů 1–3. Řeky mají vypadat jako dnes – `costSpread`/`valleyWavelength` měnit jen, když řeky vedou rovně k průlomu (podíl map, kde řeka teče rovně ze S na J nebo z V na Z, nad ≈ 60 %).
- [x] **Step 3:** `measure-caravans.ts` – karavan ročně ≈ 100 a počet bran; jen zapsat (kalibrace karavan se nemění, pokud nevypadne z mezí `markets.md`).
- [x] **Step 4:** Zlatý otisk kostry: přepsat okno u středu; přidat `it('okno přes hranici – průlom a brána (seed 20270101)', …)` – okno 32 × 32 kolem průlomu seedu 20 270 101 (souřadnice napsat do testu napevno), otisk z `skeletonKey` jako dnešní test.
- [x] **Step 5:** Výsledky do `world-skeleton.md` (tabulka jako „Výsledky měření generátoru“), nová čísla v sekci Řeky (body 3–4) s odkazem.
- [x] **Step 6:** `npm run test && npm run test:slow` – PASS.
- [x] **Step 7:** Commit `feat(game): kostra světa doladěná na hranici po horách`.

**Hotovo – odchylky:** (1) `--world` vypíše navíc **rovně tekoucí řeku** (vtok a výtok na
protějších stranách bez přítoku, i s přítokem) a **rovné úseky** (kolik map za sebou teče řeka
stejným směrem – medián, 90. p., nejdelší, počet ≥ 10 map); zrušená spojení = syrová spojení
`cut`, jejichž cesta sahá dovnitř (z toho vnitřní – oba uzly uvnitř). Režim okna je beze změny
(funkce `measureWindow`). (2) **Řeky tekly uměle rovně** – rovně 64,6–68,5 % map s řekou,
nejdelší rovný úsek 64–95 map (dlouhé svislé a vodorovné čáry na mapě světa). Příčiny: výška
Dijkstrou po 4 sousedech (vzdálenost po řádcích a sloupcích – nejlevnější sloupec vede rovně)
a údolí hodnotového šumu po čarách jeho mřížky (dlouhé úseky ležely ± 2 mapy od čar mřížky šumu).
Zkoušeno a nestačilo: drobný šum ceny (rovně 65–70 %), otočení či zkřivení šumu s Dijkstrou
(67–72 %), odtok losem mezi nižšími sousedy s Dijkstrou (61–65 %, úseky dál 65–94). **Změna
(návrh Clauda):** výška rychlým pochodem (fast marching – `HeightHeap`, `Math.sqrt`), odtok
uvnitř losem (sůl `drain`) k nižšímu sousedovi v řádku, nebo ve sloupci s vahou podle spádu,
mřížka šumu údolí otočená 3-4-5, `costSpread` 6 → 16 (s 6 tekly řeky souběžně vedle sebe ke
stejnému průlomu – obrázky mapy řek), horské políčko k nižšímu sousedovi blíž vnitřku (jinak
k nejnižšímu – s rychlým pochodem by hory jinak tekly i podél pásu; test „hory odtékají
dovnitř“). `minUpstream` 60 → 75, `widths` 75/97/137/230/500. Po změně rovně 55,2–57,7 %,
nejdelší rovný úsek 23–35 map, řeka uvnitř 10,4–11,7 %, šířky 25–40 m 14–20 %, 45 m 28–34 %,
prameny 154–178 (všechny uvnitř), průlomy beze změny, brány a stezky beze změny. Soli
`calm` a `bias` dál nepoužité, nová sůl nepřibyla. Čas odvodnění 45–170 ms na seed (dřív
13–68 ms). (3) Stínování reliéfu mapy světa (`world-relief.ts`, `SHADE_EXAGGERATION` 0,12 →
0,045) přepočtené na cenu 1–16. (4) **Karavany** (`measure-caravans.ts 1,20270101 --no-floods`):
100 karavan ročně (`CARAVANS.perYear`), brány 33 a 33, brodů řeky na stezce 134 a 122, výnos
mýta ÷ `mapValue.trade` 3,7–3,9 (strop 5,2) – kalibrace karavan beze změny. (5) Zlatý otisk:
okno u středu přepsané (jiné řeky), nové okno přes hranici se středem (76, −76) – průlom
(76, −80), brány s přechodem (69, −78) a (82, −68); test ověří i polohu průlomu a bran.
(6) Fixtury testů přepsané na nová políčka řek: `dry-cell` a `new-village` (seed 1 – řeka (−1, 9)
se stezkami (0, 9) a (0, 8), suché (−2, 8); řeka se stezkou (9, 14); domov (2, −1) s řekou
(2, 0) na severu a suchým (2, −2) na jihu), `trail-detour` (okno 80 × 80 – v 60 × 60 už nebyl
brod v ohybu), soutoky `features`/`routes` (seed 20 270 101 (−4, −12), seed 1 (8, 9)),
`route-floods` (svět 106 – řeka (−1, 2)), `riverWidthM`, svět 4242 – ves syna na sever (0, 1)
(`leave-village`, `settle-steward-departures`; (0, −1) má teď řeku), řeka (−1, 0) → (−2, 0)
(`nearby`, `domain-food`), `market` (svět 13 → 153 pro člun – ve 13 teď Vlkov (1, 0) leží na téže
řece, 117 → 144 pro povodeň na cestě), `caravans-years` (mapa T (−51, 6) řeku nemá – T zase na
spojení 2,−1,E na brodu (57, −13), S (56, −13), V beze změny; seed povodní 270 → 136, jehož povodně
padnou na příjezd karavany k T v obou rocích). `market-merchants-years`, `cell-landscape`
a `dynasty-for-village` prošly beze změny; `npm run test:slow` – pásma krajin, kostra, správce
i zlatý otisk vsi prošly.

---

### Úloha 9: Výřez se stranami k horám, zóny stěny a pochod

**Files:**

- Modify: `packages/game/src/domain/landscape/skeleton/types.ts` (`SkeletonSlice.mountains?`, `skeletonKey`)
- Modify: `packages/game/src/domain/world/skeleton/slice.ts` (`skeletonSlice` doplní `mountains` z `mountainSides` jen u mapy uvnitř; prázdný výřez s horami ≠ null)
- Create: `packages/game/src/domain/landscape/skeleton/mountain-wall.ts` (`mountainWallZones`)
- Modify: `packages/game/src/domain/landscape/skeleton/rules-map.ts` (`MOUNTAIN_WALL`)
- Modify: `packages/game/src/domain/war/march-terrain.ts` (`marchTerrain` – zóna 2 = `BASE_STEEP`)
- Test: `landscape/skeleton/__tests__/mountain-wall.test.ts`, `world/skeleton/__tests__/slice.test.ts`, `war/__tests__/march-grid*.test.ts`, `application/__tests__/cell-landscape*.test.ts`

**Interfaces:**

- Consumes: `mountainSides` (Úloha 2).
- Produces:

```ts
// types.ts – SkeletonSlice
readonly mountains?: readonly MapSide[]; // strany k horám (N, E, S, W); chybí = žádné
export function isEmptySlice(slice: SkeletonSlice | null | undefined): boolean; // types.ts – null, nebo bez řek, stezek i hor
// rules-map.ts
export const MOUNTAIN_WALL = {
  bandCells: 12, // neprůchozí pás od okraje (180 m)
  footprintCells: 50, // stopa masivu – pásmo ji neměří
  gapCells: 10, // mezera ± kolem bodu řeky a stezky na straně k horám
  edgeRiseM: [75, 115], depthCellsPerM: 0.42, waveCells: 30, // jako MOUNTAIN_PASS
  villageEdgeCells: 76,
} as const;
// mountain-wall.ts
export const WALL_NONE = 0, WALL_FOOTPRINT = 1, WALL_BAND = 2;
/** Zóny stěny po políčkách (size × size, řádek = y): 0 nic, 1 stopa masivu, 2 neprůchozí pás. */
export function mountainWallZones(slice: SkeletonSlice | null | undefined, size: number): Uint8Array;
```

- [x] **Step 1: Failing testy:**

```ts
// mountain-wall.test.ts
it('bez mountains samé nuly – i pro výřez uložený dřív', …)
it('strana N: pás bandCells u okraje je 2, do footprintCells 1, dál 0', …)
it('mezera ± gapCells kolem bodu stezky a řeky na straně k horám je 0', …)
it('roh N + E: pás souvislý přes roh', …)
// slice.test.ts
it('suchá mapa u hor má výřez s mountains a prázdnými řekami i stezkami; isDry = true, seatSlot = dry', …)
it('mapa uvnitř bez hor v sousedství výřez bez položky mountains (skeletonKey jako dřív)', …)
// march-grid test
it('buňky pochodu v pásu stěny neprůchozí, v mezeře u stezky průchozí', …) // krajina z generateLandscape s výřezem + mountains: ['N']
it('výřez bez mountains – mřížka pochodu bit po bitu jako dřív', …)
```

- [x] **Step 2:** Spustit – FAIL.
- [x] **Step 3:** Implementovat; `mountain-wall.ts` jen celočíselně (soubor je v `landscape/skeleton/**` – det-math). `marchTerrain` čte `l.skeleton`. Výřez jen s horami není prázdný: nová `isEmptySlice(slice)` (`types.ts` – null, nebo bez řek, stezek i hor) místo `isDry` v `cellSkeletonVersions` (`application/cell-landscape.ts:39`) a všude, kde generátor či ukládání sídla bere prázdný výřez jako null (`grep -rn "isDry(\|skeleton === null"`); `isDry`, `seatSlot` a `dry-cell.ts` beze změny.
- [x] **Step 4:** `npm run test` – PASS; zlaté otisky krajiny a překážek beze změny.
- [x] **Step 5:** `docs/code/landscape.md` – Kostra světa na mapě (výřez `mountains`, zóny), `docs/code/war.md` – Pohyb vojska – Mřížka (stěna hor = sráz).
- [x] **Step 6:** Commit `feat(game): výřez mapy zná hory a jejich stěna je neprůchozí`.

**Hotovo – odchylky:** (1) Test pochodu je v novém `war/__tests__/march-mountain-wall.test.ts`
(soubor `march-grid*.test.ts` neexistuje): rovná mapa s bodem řeky a krajina z `generateLandscape`
(seed 5, stezka N64 → S60, `mountains: ['N']`); „bit po bitu jako dřív“ hlídá otisk FNV terénu
pochodu výřezu bez hor spočítaný před změnou (`19e2284f`) a shoda s `mountains: []`. (2) **Průsek
stezky krajiny pás otevře, kudy vede:** trasa stezky od bodu v mezeře vede šikmo do mapy a pás
opouští až ≈ 13 políček od bodu (mimo ± 10) – osa stezky ruší sráz jako všude (`openAxis`), k okraji
se tak dál dojde jen bodem v mezeře; test chce tempo 0 jen u buněk pásu mimo průsek. Terén stěny
(Úloha 10) může trasu stezky stočit do mezery. (3) Pás stěny přepíše i vodu a brod potoka
(`markMountainWall` před `markSteep`) – potok mapy dnes smí začít na straně k horám a brodem by
pásem prošel (Úloha 10 potok ze strany k horám vyloučí). (4) Výřez jen se stranami k horám se
v generátoru bere jako suchá mapa i tam, kde dosud stálo `slice === null`: `requestedAssets`
(sídlo svobodného `premium: 2` bez typu na okrajové mapě dál průměrná mapa dorovnaná assety)
a `withSeatDiscoveries` (roky novinek jen s řekou či stezkou, jako dosud – test
`discoveries.test.ts` dával roky i prázdnému výřezu, který `skeletonSlice` nikdy nevrátí; teď
výřez se stezkou a suchý u hor beze změny). (5) Ves syna (`newMap`) na suché mapě u hor nese výřez
políčka a krajinu prázdného políčka (jako na stezce) – stěna pak platí i pro pochod k její vsi. (6) `emptyCellTerrain` beze změny – `skeletonSlice` vrací null právě
pro prázdný výřez. (7) Čísla stěny (12 / 50 / ± 10 políček) doplněna do world-skeleton.md
(Rozhodnutí plánu 9). Testy: `mountain-wall.test.ts` (zóny, `isEmptySlice`, `skeletonKey`),
`slice.test.ts` (suchá mapa u hor ≥ 200 map seedu 1, ostatní bez položky), `cell-landscape.test.ts`
(prázdné políčko u hor s verzí `skeleton: 1` a stěnou v mřížce, uložené sídlo bez `mountains`
s krajinou jako dřív).

---

### Úloha 10: Stěna hor v terénu okrajové mapy

**Files:**

- Modify: `packages/game/src/domain/landscape/skeleton/mountain-wall.ts` (`sculptMountainWalls`)
- Modify: `packages/game/src/domain/landscape/premium/relief.ts` (export `massProfile`)
- Modify: `packages/game/src/domain/landscape/skeleton/terrain.ts` (`dryTerrain`, `riverTerrain`, `generateSkeletonTerrain`)
- Modify: `packages/game/src/domain/landscape/terrain.ts` (`TerrainOptions.mountainSides`, `routeStream` – konce potoka mimo strany k horám, `chooseVillageSite` – `villageEdgeCells`)
- Modify: `packages/game/src/domain/landscape/band.ts` (měření celé mapy bez zóny ≥ 1)
- Modify: `packages/game/scripts/measure-landscapes.ts` (výřezy `hory-strana`, `hory-roh`)
- Test: `landscape/skeleton/__tests__/terrain.test.ts`, `golden.test.ts`, `skeleton-band.ts` + nový `skeleton-band-mountains.test.ts`

**Interfaces:**

- Consumes: `mountainWallZones`, `MOUNTAIN_WALL` (Úloha 9).
- Produces:

```ts
// terrain.ts
export interface TerrainOptions {
  readonly passStream?: PassStreamOptions;
  readonly mountainSides?: readonly EdgeSide[];
}
// mountain-wall.ts
/** Masiv podél každé strany k horám (kromě `skipSide` – strana průsmyku), mezery u bodů výřezu. */
export function sculptMountainWalls(
  terrain: Terrain,
  slice: SkeletonSlice,
  random: Random,
  skipSide?: EdgeSide,
): void;
```

- [x] **Step 1: Failing testy:**

```ts
// terrain.test.ts
it('strana N k horám: výška u okraje mimo mezeru o ≥ 60 m nad úpatím, v mezeře u stezky ne', …)
it('ves aspoň villageEdgeCells od strany k horám, potok nezačíná ani nekončí na ní', …)
it('výřez bez mountains – terén bit po bitu jako dřív', …) // porovnat hash výšek s generateSkeletonTerrain bez položky
```

`skeleton-band.ts`: `'hory-strana': { world: 1, rivers: [], trails: [], mountains: ['N'] }`, `'hory-roh': { world: 1, rivers: [], trails: [], mountains: ['N', 'E'] }`, `'hory-řeka'`: rovně + `mountains: ['S']` (výtok řeky v mezeře stěny); `skeleton-band-mountains.test.ts` = `describeSkeletonBands(['hory-strana', 'hory-roh', 'hory-řeka'])`. Zlatý otisk: `golden.test.ts` + výřezy `hory-strana`, `hory-roh` × 2 seedy.

- [x] **Step 2:** Spustit – FAIL.
- [x] **Step 3:** Implementovat podle Rozhodnutí plánu 9–10: stěna se staví po výškách a sesypání svahů, před potokem a místem vsi (potok i ves se jí vyhnou), louky vsi beze změny (`reliefKeep`). Pásmo: `measureLandscape` vynechá zónu ≥ 1 u podílu lesa a úrodných políček (jako `riverCorridorMask`).
- [x] **Step 4:** `npm run test && npm run test:slow` – PASS; pásmo ≥ 95 % do `MAX_ATTEMPTS` pro tři nové výřezy.
- [x] **Step 5:** `measure-landscapes.ts 30 --skeleton hory-strana,hory-roh` – první pokus a ms / pokus do `world-skeleton.md` (Výsledky měření generátoru); vizuální kontrola jen jedním snímkem `/dev/landscape` na konci (menší).
- [x] **Step 6:** `docs/code/landscape.md` – Kostra světa na mapě: stěna hor v terénu a pásmu.
- [x] **Step 7:** Commit `feat(game): okrajová mapa má k horám horský masiv`.

**Hotovo – odchylky:** (1) **Masiv se staví na hotový terén** (jako masivy průsmyku – po
mokřadech, před posunem výšek o minimum), ne hned po sesypání svahů: koryto potoka (`carveStream`)
drží svahy údolí nejvýš 0,9 m na políčko od vody přes celou mapu a masiv postavený před ním
srazilo na ≈ 50 m. Potok a ves se stopě vyhnou už při výběru: `TerrainOptions.mountainWall`
(`MountainWallOptions` – strany, zóny, `villageEdgeCells`, `footprintCost`, `sculpt`) místo
`mountainSides`; potok pásem neprojde, ve stopě přirážka `streamFootprintCost` = 8. Kolem vody
uvnitř stopy (řeka v mezeře, potok, který do stopy zabloudí) má masiv údolí jako v mezeře, vodu,
okolí vody a rovinu vsi nemění (`reliefKeep`). (2) `sculptMountainWalls(terrain, slice, random,
skipSide?: MapSide)` – terén jako `Pick<Terrain, 'size' | 'heights' | 'water' | 'villageSite'>`,
`skipSide` je strana mapy (bod stezky průsmyku), ne `EdgeSide`. Údolí v mezeře je rovné kolmo
k okraji přes celou stopu (dno ± 5 → 9 políček, stěny 0,24 m/m, osa zvlněná šumem, u okraje
přesně u bodu); nová čísla `warpCells`, `warpWaveCells`, `roughM`, `roughCells`,
`valleyFloorCells`, `valleyWallSlope`, `valleyFootCells`, `streamFootprintCost` v `MOUNTAIN_WALL`.
Z `relief.ts` se exportují i `waveNoise`, `smoothMin`, `footed`; z `pass-entry.ts` `edgeSideOf`.
(3) **Potok v rohu kotliny** (hory N + E) teče mezi dvěma sousedními volnými stranami (od volné
strany vylosovaného směru k druhé) – „voda od okraje k okraji“ (`spansOppositeEdges`) na mapě
u hor = voda mezi dvěma stranami mimo hory. Soutok potoků (přítok) se na mapě u hor nestaví.
Potok mapy s řekou (`planMapStream`) nezačíná na straně k horám ani v pásu a napřed zkouší starty
dál od hor než ves (napoprvé 23 → 70 % u `hory-řeka`). (4) **Pásmo** (Rozhodnutí plánu 10
upraveno, návrh Clauda): bez stopy masivu jen převýšení; podíl lesa i úrodná políčka celé mapy,
dolní mez úrodných políček × podíl mapy mimo stopu (`usableShare`). Měření bez stopy i u lesa
a úrodných políček vyřadilo mapu v rohu kotliny 28 z 30 (les 0,43–0,53 – zbytek mapy je hlavně
louka kolem vsi, úrodná 1 600–2 400) a mapu u jedné strany 11 z 30. `checkSkeleton` vrátí
`mountains`, když ves leží blíž než 76 políček ke straně k horám (místo se nenašlo – suchá mapa
pak dřív měla střed mapy). (5) Stezka krajiny vede mezerou sama (údolí je levnější): v pásu do
± 5 políček od bodu stezky (seedy 1–5), dál se k vsi stáčí. (6) Měření `measure-landscapes.ts 30
--skeleton hory-strana|hory-roh|hory-řeka` (napoprvé 70 / 87 / 70 %, 196–246 ms na pokus při
vytíženém stroji) v world-skeleton.md – Výsledky měření generátoru; snímek scény místo
`/dev/landscape` v závěrečné zprávě úlohy. Testy: `terrain.test.ts` (stěna N ≥ 60 m nad úpatím,
mezera < 30 m; ves a potok u N, N + E, W a řeky se S; bez hor bit po bitu), `golden.test.ts`
(`hory-strana`, `hory-roh` × seedy 1 a 42 – přijaté napoprvé), pásmo
`skeleton-band-mountains.test.ts`; zlaté otisky krajin a překážek bez hor beze změny.

---

### Úloha 11: Brána – masivy průsmyku na straně hor

**Files:**

- Modify: `packages/game/src/domain/landscape/skeleton/terrain.ts` (`dryTerrain` – volba průlomu)
- Modify: `packages/game/src/domain/landscape/skeleton/pass-entry.ts` (`passEntryTrails` beze změny; nová `mountainPassEntries`)
- Test: `landscape/skeleton/__tests__/terrain.test.ts`, pásmo prémie průsmyku (`premium/__tests__/*band*` – výřez brány u hor), `golden.test.ts` (výřez `brána-hory`)

**Interfaces:**

- Consumes: `SkeletonSlice.mountains`, `sculptMountainWalls(…, skipSide)` (Úloha 10).
- Produces:

```ts
/** Body stezky, kde smí být průlom průsmyku, na stranách k horám; [] = los jako dnes. */
export function mountainPassEntries(
  slice: SkeletonSlice,
  size: number,
  cornerGap: number,
): SkeletonTrailPort[];
```

- [x] **Step 1: Failing testy:**

```ts
it('brána s horami na N: průlom průsmyku na straně N u bodu stezky N', …) // trailEdgePoint(entry).side === 1 (sever – `EDGE_SIDE` v pass-entry.ts)
it('bod stezky k horám u rohu (at < cornerGapCells): průsmyk losem jinde, mezera u stezky k horám zůstane', …)
it('výřez bez mountains – volba průlomu jako dřív', …) // stejný terén jako dnes pro výřez brány bez položky
```

- [x] **Step 2:** Spustit – FAIL.
- [x] **Step 3:** `dryTerrain`: `mountainPassEntries` neprázdné → los jen z nich (stejný `pick` ze seedu), jinak dnešní los; strana zvoleného průlomu = `skipSide` pro `sculptMountainWalls`.
- [x] **Step 4:** `npm run test && npm run test:slow` – PASS (pásmo prémie `mountain-pass` s výřezem brány u hor ≥ 95 %).
- [x] **Step 5:** `docs/code/landscape.md` – Prémie na kostře (průsmyk na straně hor).
- [x] **Step 6:** Commit `feat(game): průsmyk brány stojí na straně hor`.

**Hotovo – odchylky:** (1) **Voda od okraje k okraji** (`spansOppositeEdges` v `band.ts`) počítá
stranu k horám, když se jí voda dotkne v mezeře stěny (zóna 0 u okraje) – potok z průlomu na straně
hor jinak spojoval jen jednu volnou stranu (protější) a pásmo odmítlo každý pokus (`water-edges`;
platilo i před úlohou – průsmyk na bráně u hor tak nevznikl nikdy). Výtok řeky mezerou se teď
počítá také; mapy bez řek a stezek na straně k horám beze změny (zlaté otisky `hory-*` stejné).
(2) **`passStreamRoute` zná stěnu** (`wall` z `buildTerrain`): pás neprojde, ve stopě přirážka
`wallStreamCost`, cíl na protější straně mimo pás; je-li protější strana k horám (průlom losem
naproti horám), cíl na bočních stranách mimo hory (`passStreamGoals`). Bez `mountains` bit po bitu
(otisky terénu průsmyku `sever–jih`, `stezka` spočítané před změnou). (3) **Jeden masiv i v rohu
kotliny:** stěnu na straně průlomu nahradí masivy průsmyku (`skipSide`); `skeletonPassPlan` dá do
plánu `walls` (strany stěny mimo průlom) a předhůří průsmyku (`foothillAt`) k jejich stopě končí
oblým svahem (`wallFootDistance`) – jinak se pahorky 10–45 m vršily na masiv stěny sousední strany.
Masiv průsmyku a stěny v rohu se nesčítají (`sculptPass` míří k výšce nad dnem průlomu, nad
vyšším terénem nic nepřidá). (4) **Brány** (seedy 1, 2, 3, 500 001, 20 270 101, i po Úloze 7):
ze 155 bran 12 posunutých z brodu dovnitř (bez hor, průsmyk jako dřív), **119 s průsmykem na
straně hor**, 18 jen s bodem stezky naproti horám (bod stezky k horám u rohu, < `cornerGapCells`)
– ves se nevejde 76 políček od průlomu i od hor (`PASS_STREAM.villageEdgeCells` +
`MOUNTAIN_WALL.villageEdgeCells` > 127), průsmyk tam nevznikne (`BandFailureError`, ověřeno), a 6
bez bodu pro průlom (obě stezky u rohů – jako dřív); otázka pro Martina níž. (5) Testy:
`terrain.test.ts` – průsmyk brány u hor (body průlomu, průlom na straně S a stěna tam nestojí,
bod u rohu – průsmyk jinde a mezera zůstane, bez hor bit po bitu); `skeleton-trail-types.test.ts`
– výřezy `brána-hory` a `brána-roh` (hory na S i E – stěna E zůstane; průlom u bodu stezky
k horám, masivy ≥ 60 m, pásmo, kontrola typu);
`golden.test.ts` – `brána-hory` bez prémie a s průsmykem × seedy 1 a 42; pásmo
`skeleton-gate-band.test.ts` (`mountain-pass` × `brána-hory`) – ≥ 95 % z 300 seedů prošlo
(569 s při vytíženém stroji).
(6) **Oprava – brána u rohu** (otázka 3, návrh Clauda – technika): bod stezky na hranici světa
(hrana přechodu brány a první hory – `insideWorld` jen na jedné straně, z obou stran stejně) leží
na políčku `SKELETON.port.gateMargin` … 127 − `gateMargin` (30 = `MOUNTAIN_PASS.cornerGapCells`,
hlídá test) a v rohu kotliny (přechod má hory i na sousední straně) aspoň
`MOUNTAIN_WALL.footprintCells` (50) od toho rohu (`gatePortRange` v `slice.ts`, `trailPortAt(…,
range)` – bod v rozsahu zůstane, jinak los z rozsahu stejným číslem hrany); ostatní body bit po
bitu, zlatý otisk kostry (i okno přes hranici z Úlohy 8) beze změny. Generování průsmyku na všech
branách (kostra před doladěním z Úlohy 8) ukázalo, že kromě 18 + 6 bran u rohu nevzniklo ani 20 z 119 „na straně hor“ – všechny
v rohu kotliny s průlomem 30–45 políček od rohu se sousední stranou k horám (`water-edges`:
pramen potoka průlomu, `trailGapCells` od bodu, leží ve stopě stěny sousední strany a voda se
okraje v mezeře nedotkne); od 46 políček prošly všechny. Brána, kde se průlom přesto nevejde
(žádný bod pro průlom, průlom naproti horám nebo ve stopě stěny sousední strany – `passFits`
v `pass-entry.ts`, losuje se z `passEntryCandidates` jako v `dryTerrain`), průsmyk nenabízí
(`worldSeatSlot` → null). Po opravě (kostra po Úloze 8) ze 155 bran 137 s průsmykem na straně
hor, 12 posunutých dovnitř bez hor, 1 posunutá dovnitř bez bodu pro průlom (seed 1 (−88, −6) –
obě stezky u rohů, průsmyk nenabízí) a 5 bez místa sídla (mapa s řekou 1, křižovatka 3, konec
stezky 1 – jako dřív); průsmyk se vygeneroval na všech 149 branách, které ho nabízejí
(`generateAcceptedLandscape`, seed krajiny z políčka). Testy `world/skeleton/__tests__/gate-port.test.ts`
(odstup bodu brány na 5 seedech, brána seedu 2 (97, 34), každá brána průsmyk nabízí jen tam, kde
se vejde) a `premium/__tests__/skeleton-gate-corner.test.ts` (brány seedu 1 (49, 79) a seedu 2
(76, 71, roh kotliny) – dřív `BandFailureError`, teď průsmyk u bodu stezky k horám).

---

### Úloha 12: Mapa světa (dev) – hory, průlomy, hranice

**Files:**

- Modify: `apps/web/lib/world-map.ts` (`WorldMapDrawing`: `bounds`, `mountains`, `outlets`, `border` místo `radiusMaps`)
- Modify: `apps/web/components/world-map/WorldMapSvg.tsx` (vrstva `border`: obrys místo kruhu, hory, průlomy), `apps/web/app/game/world-map/page.tsx` (velikost z `bounds`), `apps/web/app/dev/skeleton/page.tsx` (je-li tam kruh)
- Modify: `packages/game/src/domain/world/rules-world.ts` (smazat `radiusMaps`), všechny zbylé odkazy
- Test: `apps/web/lib/__tests__/world-map.test.ts`, `apps/web/e2e/world-description.spec.ts` (stávající – musí projít)

**Interfaces:**

- Consumes: `worldMask`, `worldDrainage(seed).outlets`, `keptTrailPath`, `borderGates`.
- Produces:

```ts
export interface WorldMapDrawing {
  readonly bounds: CellRect; // obdélník vnitřku i hor (outer)
  readonly mountains: readonly (readonly [y: number, fromX: number, toX: number])[]; // řádky horských políček
  readonly outlets: readonly GridCell[];
  /** Obrys vnitřku – uzavřená lomená čára po hranách políček (souřadnice rohů). */
  readonly border: readonly (readonly [number, number])[];
  readonly rivers: …; readonly trails: …; readonly nodes: …; readonly fords: …; readonly gates: …; // beze změny
}
```

- [x] **Step 1: Failing test** (`world-map.test.ts`): `it('výkres má hory, 1–3 průlomy a uzavřený obrys; řeky jen uvnitř a v horách', …)` – `border[0]` = `border.at(-1)`, každý průlom `isMountain`, žádná řeka mimo `D`.
- [x] **Step 2:** Spustit – FAIL.
- [x] **Step 3:** Výkres: hory šedě (řádky jako `rect`), průlomy modrou značkou, obrys fialově (barva dnešního kruhu), brány beze změny; žádné popisky (vývojový mód – vrstvy se zapínají jako dnes).
- [x] **Step 4:** `grep -rn "radiusMaps" packages apps --include=*.ts --include=*.tsx | grep -v node_modules` – jen `CATTLE_PLAGUE.radiusMaps` (jiný význam); `npm run typecheck && npm run test`.
- [x] **Step 5:** `npm run test:e2e` (sériově) – PASS; jeden menší snímek `/game/world-map` pro Martina na konec zprávy.
- [x] **Step 6:** `docs/code/world.md` – Popis světa – Mapa světa (vývojový mód).
- [x] **Step 7:** Commit `feat(web): mapa světa kreslí hory, průlomy a hranici`.

**Hotovo – odchylky:** (1) `outlets` nese i jméno řeky – `{ cell, river }` (`riverNameAt`),
popisek průlomu v `title` „Průlom – řeka …“ (modrý kosočtverec `world-map-outlet`). (2) Hory jsou
**samostatná vrstva „Hory“** (`data-layer="mountains"`, zapnutá od začátku, šedě průsvitně nad
reliéfem – jde vypnout zvlášť), obrys a průlomy ve vrstvě Hranice vedle bran. (3) Řeky ve výkresu
i z horských políček (soutěska průlomu a úsečka z průlomu ven) – dřív jen z vnitřku. (4) Obrys
počítá exportovaná `borderOutline(mask)` (hrany mezi políčkem uvnitř a mimo, jedna smyčka proti
směru hodinových ručiček, v úhlopříčném dotyku zahne doprava); test jediné smyčky přes všechny
hrany i pro seedy 1, 2, 3, 500 001. (5) Výchozí výřez `fullWorldView(bounds)` – střed obdélníku
masky (ne políčko 0, 0) a strana o 6 map větší než delší strana obdélníku; nadpis stránky nese
rozměr obdélníku. (6) `border-placement.test.ts` – dřívější kruh hranice jako `R = 100` (ne
`WORLD_BORDER.radiusMaps`); `/dev/skeleton` kruh nekreslil – beze změny; zbylé `radiusMaps` jen
`CATTLE_PLAGUE.radiusMaps` a parametr `circleShape`. (7) e2e `world-description.spec.ts` (mapa
světa) navíc ověří obrys, žádný kruh ve vrstvě Hranice, řádky hor a popisek průlomu.
(8) Mimo úlohu: `newcomers.test.ts` (svobodný nováček, seed 4242) padal už na 77b7b4bcc – sídlo
teď stojí na políčku se stezkou a jeho výřez nese objížďku a tok karavan; očekávání bere
`withTrailDetour` jako `seatAt` (jen test, výsledek umístění beze změny).

---

### Úloha 13: Závěrečné ověření a vývojový svět

**Files:** jen ověření a dokumentace (`docs/code/world.md`, `docs/design/world-skeleton.md` – stav).

- [ ] **Step 1:** `npm run typecheck && npm run lint && npm run test && npm run format:check && npm run check:docs` – vše zelené.
- [ ] **Step 2:** `npm run test:slow` a `npm run test:e2e` (sériově) – PASS.
- [ ] **Step 3:** `npm run skeleton-check` (jen čte, `bohemia`) – vypsat, kolik sídel se liší od nové kostry; sídla zůstávají (Uložení – výřez drží sídlo).
- [ ] **Step 4 (koordinátor, ne subagent):** záloha a `npm run db:seed-test-world -- --reset` do `bohemia_play`; worker a dev server z čistého worktree (paměť „Worker a dev server z čistého worktree“); Martinovi celou URL mapy světa.
- [ ] **Step 5:** `world-skeleton.md` – Hranice po horách: „hotovo 2026-12-xx“, odkaz na výsledky měření; commit `docs: hranice po horách hotová`.

---

## Otázky pro Martina

1. ~~**Vnitřní stezka přes hory.**~~ **Rozhodnuto 9. 12. 2026 – zrušit** (návrh Clauda, plyne z Martinova „Platí to“ na „přes hory se nechodí, ze světa jen branami“; `world-skeleton.md` – Otevřené otázky 4). Stezka mezi dvěma vsemi uvnitř může na pár map uhnout do hor a vrátit se (ohyb spojení). Má se taková stezka zrušit (vsi zůstanou spojené jinudy, nebo budou na konci stezky), udělat z obou míst brány, nebo ji nechat vést přes hory? **Doporučení: zrušit** – přes hory se nechodí a brána má vést do cizích zemí. Plán počítá s doporučením (Rozhodnutí plánu 6); jiná odpověď změní jen `trailConnectionKind`.
2. ~~**Okrajová mapa pod horami jako místo pro hráče.**~~ **Rozhodnuto 9. 12. 2026 – přeskočit, dokud jsou jinde volné** (Martin: „Přeskočit, dokud jsou jinde volné“; `world-skeleton.md` – Otevřené otázky 5). `seatWorld` vrací `SeatWorld` s `lastResort` (okrajová mapa pod horami mimo bránu), umístění hledá napřed bez nich (`seatPasses`) – `placeCluster`, `placeSeat`, `nearestCellAround`; brána s průsmykem beze změny. Původní text: U jedné strany zabere svah masivu asi půl kilometru (≈ třetinu mapy, v rohu víc) – les, zvěř a kámen, pole ne. Dávat ji nováčkům a synům jako každou jinou mapu, když louky a pole kolem vsi zůstanou jako jinde, nebo ji přeskočit, dokud jsou jiné volné? **Doporučení: jako jinou mapu** – pásmo srovnatelnosti ji změří bez masivu, jako mapu s řekou bez koryta a nivy (Rozhodnutí plánu 10).
3. ~~**Brána, kde stezka vchází do hor u rohu mapy**~~ **Rozhodnuto 9. 12. 2026 – posunout** (návrh
   Clauda, technika – brána nabízela průsmyk, který nevznikl, a hráč by dostal chybu): bod stezky
   na hranici světa aspoň 30 políček od rohu, v rohu kotliny aspoň 50 od rohu se sousední stranou
   k horám; brána bez místa pro průlom průsmyk nenabízí (Úloha 11, odchylka 6). Původní text: **Brána, kde stezka vchází do hor u rohu mapy** (Úloha 11 – 18 ze 155 bran na 5 seedech,
   dalších 6 má u rohu obě stezky). Průsmyk potřebuje masiv po obou stranách stezky – u rohu se
   na straně hor nevejde, a naproti horám se nevejde ves (od průsmyku i od hor aspoň 1,1 km).
   Na takové bráně průsmyk nevznikne (generátor vyčerpá pokusy). Posunout místo, kde stezka
   brány vchází do hor, dál od rohu (mění jen stezku na hranici brány a první horské mapy – tu
   nikdo nedostane), nebo nechat takovou bránu bez průsmyku? **Doporučení Clauda: posunout** –
   brána je průsmyk (Hranice po horách).
