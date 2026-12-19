# Krajina – generování a vrstvy

Mapa kódu – podrobnosti k mechanikám (přesunuto z CLAUDE.md 21. 10. 2026). Pravidla a rozhodnutí: [docs/design/landscape.md](../design/landscape.md) v `docs/design/`.

- **Generování** (`packages/game/src/domain/landscape/`): `generateLandscape(seed, versions)` –
  vrstvy terén a voda → vegetace → úrodnost, každá s vlastním seedem (`deriveSeed`) a verzí.
  Pásmo srovnatelnosti hlídá `checkBand(landscape, versions)` (pásmo podle verzí – `bandFor`,
  `BAND_V1` / `BAND_V2` v `band.ts`) a testy na 300 seedech. Po změně generátoru pusť
  `measure-landscapes` a zkontroluj podíl krajin na první pokus, čas a louky do 600 m od vsi.

- **Hodnota mapy a dorovnání assety** (premium-landscapes.md – Kalibrace; `premium/value.ts`,
  `premium/calibrate.ts`, deterministická vrstva – `detExp` v `det-math.ts`): `mapValue(l)` –
  hodnota hotové krajiny v kg obilí za rok s vahou času (τ = 200 let, `streamFrom`, `streamFor`)
  po složkách: úrodná půda za celou mapu (louka mimo mokřad a neprůchodný svah `CLIMB_SLOPE`,
  přílohová soustava `fieldKgPerHa`), mokré louky (seno), les (dřevo do spotřeby vsi a lov do
  1 km – `reachLand`, zrcadlo `wildlifeLandAtCenter`, u nivy lužní les), voda (ryby), obrana prémiové plošiny
  (`shortestWall` – nejkratší smyčka kolem obrysu po políčkách, neprůchodný svah a řeka mimo brod
  zadarmo, proti smyčce bez terénu; × cena valu s palisádou za rok) a obchod z toku dálkových
  karavan (`tradeDetourMapsPerYear(slice)` – Σ objížděk karavan, které mapou ročně projedou,
  `SkeletonSlice.caravanDetourMaps` z `withTrailDetour`; výřez bez toku – sídla uložená dřív – jako
  dřív `MERCHANTS.passesPerYear` × `trailDetourMaps`, bez stezky 0 – × den karavany `CARAVAN_DAY_KG`,
  brod nivy a meandru mínus dny povodně; plán mostů – Úloha 4b). Čísla `PREMIUM_VALUE` (cíl `targetKg`
  = medián nivy) a `ASSET_VALUE` (hodnota jednotky velikosti assetu a meze velikosti `sizes`;
  roky od startu světa podle toho, od kdy asset hra opravdu využívá – lom od roštové hradby
  `FORTIFICATIONS.wallFromYear.crib`, hluboké zlato od roku 1100, ruda a hlína od začátku: ruda
  jako úspora tavby krevelu proti bahenní rudě na kg hřiven × hřivny, které ves sama zpracuje –
  `RICH_ORE_SAVING_KG`, keramika na prodej čistě podle pravidel hrnčíře – `POTTERY_NET_KG`);
  `assetValue(asset, size)` před položením, `placedAssetsValue(l)` po něm (brtě a náplavy podle
  skutečně položených, honitba podle lesa honitby `huntForestHa`, černozem je už v půdě, obchodní
  stezka v obchodu `mapValue.trade`). Čísla
  vsi, jejichž import by zacyklil generátor (`TYPICAL_FOOD_COSTS`, `HAY`), zrcadlí
  `PREMIUM_VALUE.village` – hlídá `calibrate.test.ts`. ≈ 25 ms na mapu.
- **Dorovnání v generátoru** (`calibratedLandscape` v `generate.ts`): prémie na kostře
  (`premium: 2`) bez zadaných assetů a sídlo odříznutého nováčka (suchá mapa bez typu
  s `premium: 2` – `requestedAssets`) – krajina bez assetů → `mapValue` → rozdíl k cíli; pod cílem
  `drawAssets(rozdíl, assetDrawOrder(deriveSeed(seed pokusu, 'premium-assets')), vyřazené, místo)`
  – zásoba v zamíchaném pořadí bez `excludedAssets(typ)` (černozem jen odříznutý nováček –
  `chernozemPatchCells` v `soil-forest.ts`, rovina mimo les od vsi dál), každý asset v mezích velikosti tak velký, aby rozdíl co nejvíc
  zaplnil, zlato (náplavy a hluboké ložisko) jen do `CALIBRATION.goldCapShare` rozdílu, asset,
  jehož nejmenší velikost rozdíl přetáhne o víc než `overshootKg`, se přeskočí; brtě a náplavy
  nejvýš tolik, kolik se jich vejde (`assetRoom` – hledá se v krajině bez assetů). Asset, který
  se nevešel (`missingPremiumAssets`), se vyřadí a směs se vylosuje znovu. **Lom na nivě, Skalním
  meandru a soutoku:** `quarryPlan(vstup, ostrožny)` – celá zvednutá stěna (za hranou i konce)
  mimo `quarryKeepOut` (`QUARRY_SPUR_CLEAR` v `deposits.ts`: plošina ostrožny nad řekou a rovina
  města do 10 políček, hřbet za šíjí 30 políček za konec šíje ±30 od osy, pás ±8 políček od úsečky
  ves–střed plošiny); pojistka `quarryBreaksType` – lom, jehož skalní stěna (`cliffWallsOf`)
  nepokryje aspoň `QUARRY.minFaceShare` čela, nebo s nímž krajina neprojde `checkPremium`, se
  vyřadí jako asset, který se nevešel. Přijetí dorovnává jen
  pokus, jehož krajina bez assetů projde pásmem (`acceptBare`). Prémie verze 1 (vývojová sídla)
  dál `PROVISIONAL_ASSETS`, zadané assety beze změny, ostatní průměrné mapy bez assetů. Přijetí
  prémiové mapy ≈ 1,3× déle než bez dorovnání.
- **Obchodní stezka jako asset** (premium-landscapes.md – Kalibrace, Stezka jako asset; Martin 2. 12. 2026: „Ano, dejme u nich stezku jako jeden z assetů“): `PremiumAsset` = `StockAsset`
  (zásoba – `PREMIUM_ASSETS`, jen z ní losuje `assetDrawOrder`; pořadí beze změny) | `'trail'`.
  `skeletonAssets(type, slice)` (`premium/assets.ts`) – niva a Skalní meandr (`TRAIL_ASSET_TYPES`)
  na výřezu se stezkou dostanou `{ asset: 'trail', size }` jako první asset (velikost z toku karavan
  místa `caravanDetourMaps`, výřez bez toku dřívější `trailDetourMaps`, bez objížďky 0)
  (přidá ho `assemble` v `generate.ts` – generátor ho nepokládá ani nelosuje); na řece bez stezky
  ho nemají – `mapValue.trade` je 0 a rozdíl dorovná zásoba. Pravidlo místa `TRAIL_ASSET_PASS`
  (`asset-passes.ts`) vlastní prvek nemá – stezka přes brod zůstává prvkem typu `route`, takže
  prvky a otisky map na brodu jsou beze změny; `placedAssetsValue` ho počítá 0 (je v obchodu),
  `assetValue('trail', mapy)` = obchod mapy na brodu (`UNIT_KG.trail` – mapa objížďky karavany
  za rok; výřez bez toku má obchod `passesPerYear`× víc). Web: prvek `route` nivy
  a meandru ukáže panel assetu (`premiumSiteSource`, `PREMIUM_ASSET_TEXTS.trail`, portrét
  `premiumSourceSrc` – ikona kupců `icons/resources/merchants.png`, vlastní ikona stezky zatím
  chybí).
- **Měření hodnoty** (jen měření, hra ho nevolá): `packages/game/scripts/measure-premium-value.ts
[map na typ] [--json soubor] [--types …]` – pro průsmyk, nivu, Skalní meandr, soutok, nivu
  a meandr na řece bez stezky (`river-floodplain@řeka`, `meander-spur@řeka`), odříznutého
  nováčka a průměrnou mapu změří hodnotu před dorovnáním a po něm, složky, četnost assetů, zlato
  a čas generování. Výřezy jsou skutečná místa kostry světa uvnitř hranice (`skeletonSlice` na
  mřížce světa seedu 500 001, místo podle `worldSeatSlot`, průsmyk na každé bráně `borderGates`,
  objížďka a tok karavan `withTrailDetour`), každý jiný; výřez, na kterém typ pásmem neprojde, se
  přeskočí. Vedle obchodu z toku karavan ukáže i dřívější obchod (4 karavany × objížďka úseku) na
  týchž mapách a co mapě chybí do cíle. 48 map na typ ≈ 10–12 min (pod souběžnou zátěží).

- **Verze vrstev:** nová sídla `CURRENT_LAYER_VERSIONS` – terén 2 a překážky 2 (skály u potoka, 20. 10. 2026), vegetace a úrodnost 2 (víc kvalitní louky kolem vsi, 18. 10. 2026); nová sídla do 20. 10. `PREVIOUS_LAYER_VERSIONS` (`{ 1, 2, 2, 1 }`), sídla založená do 18. 10.
  `INITIAL_LAYER_VERSIONS` (vše 1, Vlkov). Staré verze se generují dál beze změny (`vegetationV1`,
  `byWaterDistance`, terén bez `sculptStreamRocks`) – zlatý otisk krajiny (`generate.test.ts`)
  i vrstvy překážek (`obstacles.test.ts`) hlídá všechny tři. Náhled `/dev/landscape` už starší verze
  nevolí (generuje vždy s `CURRENT_LAYER_VERSIONS`).

- **Skály u potoka** (landscape.md – Skály u potoka, terén 2 – `stream-rocks.ts`, jen server):
  v ostrém ohybu (poloměr osy pod 1,5 šířky koryta, stočení přes 50° – `sharpBends`) skalní ostroh
  4–9 m, na vnější straně oblouků nárazový břeh podle výšky okolí (v rovině 1,5 m hlinitý, nejvýš
  8 m skála), na ≈ 1 z 7–8 map zaříznutý meandr (smyčka Ω vložená do osy – `planPromontory`,
  `buildStream` se `StreamLoop`) s ostrožnou 0,7–1,5 ha, 8–12 m nad nejvyšší hladinou smyčky
  (`sculptStreamRocks` – potok ve smyčce klesá); strana toku obrácená ke středu smyčky je zalesněný
  svah `PROMONTORY.innerSlopeM` (0,42 m/m) bez skalní stěny (`bankLeft` / `bankRight` tam 0),
  vnější strana skalní nárazový břeh. Terén se jen zvedá –
  osa, hladina, brody, tůně a voda zůstanou (bez ostrožny bit po bitu jako terén 1), do 450 m od
  místa pro vesnici nic. Data: `StreamPoint.bankLeft` / `bankRight` (výška stěny, přenos ve
  Float32 – `landscape-transfer.ts`, `StreamSample.bank`) a `Landscape.promontories` /
  `promontoriesOf` (druh, obrys plochy, šíje, výška, plocha – obecná data pro budoucí hradiště
  a zvláštní místa). Scéna: čelo stěny se suťovým svahem od okraje vody (`render-surface.ts` –
  `cliffBank`, `cliffFaceM`), skála a suť v `ground-layers.ts`, balvany v korytě
  (`decor-placement.ts`); vrstva překážek 2 výchozy a suť na stěnách (`cliff-rocks.ts`, zdroj
  `cliffRock`). Náhled `/dev/landscape` – seedy s ostrožnou a tlačítko **Ostrožna** (obrys).

- **Soutok potoků s ostrožnou** (landscape.md – Místa pro hrad v průměrné krajině, terén 2 –
  `stream-confluence.ts`, jen server): na mapě bez smyčky a bez průsmyku los
  `STREAM_CONFLUENCE.chance` z vlastního seedu (`deriveSeed(seed, 'stream-confluence')`, ostatní
  losy se nepohnou); `planTributary` vybere bod potoka (daleko od vsi, okraje, tůní a brodů)
  a stranu, přítok vede `routeStream` s cílem od okraje mapy do bodu 8 políček před soutokem, dál
  rovně pod úhlem 40–60°; `planStream` + `buildStream` s užšími šířkami a menšími meandry (okraj
  níž než soutok – plán se otočí). Plošina (ovál) v klínu nejblíž soutoku, kam se vejde.
  `generateTerrain` (`buildTerrain`) vyhloubí potok a pak přítok (`carveStream` s dnem nejníž
  v soutoku), skály u potoka nad vodou obou toků a `sculptConfluenceSpur` tvaruje klín: plošina,
  boky `flankM`, dno údolí (`valley`), šíje a vyšší krajina za ní; plošina aspoň `minFlankM` nad
  nejvyšším dnem údolí v pásu `footCells` za ní (toky nad soutokem stoupají – jinak by bok byl
  nízký a svah plošinu neuzavřel); když plošina nevyjde, terén se spočítá
  znovu bez soutoku (bit po bitu jako mapa bez soutoku). Data: `Landscape.tributary` (osa jako
  `stream`, bez stěn; brod `withStreamFord` v `assemble`, přenos `landscape-transfer.ts`
  a `quantize.ts`), `Promontory.kind` `stream-confluence`; ostrožny potoka (`meander`,
  `stream-confluence`) vynechávají plošiny prémií (`STREAM_PROMONTORY_KINDS` – `premium/route.ts`,
  `premium/relief.ts`). `streamCenterline` spojí potok s přítokem (`nearest`, `nearestPair`; body
  osy jen potoka) – pěšiny, vrstva překážek i scéna (břehy, proud) vidí přítok jako potok.
  Testy `stream-confluence.test.ts` a pomalý `stream-confluence-band.test.ts` (podíl map, pásmo).
- **Skalní stěny** (landscape.md – Skalní stěny, 30. 11. 2026 – `cliff-walls.ts`, server
  i prohlížeč, jen det-math): herní výšky se nemění – stěny jsou data hotové krajiny
  (`cliffWallsOf`, mezipaměť podle objektu krajiny, z krajiny s přesností přenosu; terén 1 bez
  výšek stěn u toku je nemá). **V údolí** (`valleyWalls`): stanice toku po 7,5 m (potok i řeky
  kostry a prémie), na každé straně pás svahu `valley.bandM` (90 m) od okraje vody (za hlinitým
  nárazovým břehem až od 20 m, u skalního břehu nad 2,5 m nic) – dolní konec pásu, který má
  největší převýšení i se sousedními stanicemi (`bandPoints`); převýšení aspoň `minRiseM` (4,5 m),
  souvislé úseky bez skoku 45–150 m (`runsToWalls`). Pás nesmí překročit vodu (`riseAlong` – body
  po 7,5 m na souši). **Čelo ostrožny** (`promontoryWall`, všechny druhy `Landscape.promontories`):
  oblouk obrysu kolem bodu nejdál od šíje, nejvýš 150 m, pás 60 m pod hranou plochy, dolní konec
  aspoň 3 m od vody (`waterM` – u vody se posune do kopce); dolní konce volí `continuousPoints`
  naráz pro celý oblouk (sousední nejvýš o krok – pás nepřeskakuje, nejvíc platných bodů, pak
  největší převýšení) a nejvýš 2 body s polovičním převýšením mezi platnými stěnu nepřeruší.
  **Lom** (`quarryWall` – `quarryPlanOf`, `quarrySite`; stavební kámen i průsmyk): celé čelo lomu,
  pás 45 m od hrany ke vsi. Odstupy (`allowed`): celý pás 150 m od místa pro vesnici, 60 m od
  brodů (čelo ostrožny 30 m), 30 m od stezky kostry (`skeletonFeaturesOf`) a prvků prémiových
  typů (`premiumFeaturesOf` – kromě řeky, lomu a ostrožny, `OWN_SITES`; čelo ostrožny a lom
  i kromě honitby, `ignoreSites`), mimo mokřady a stružky (`wetMaskOf`); brod, stezka a bodový
  prvek pod ostrožnou oblouk zkrátí (`longestRun`). Data: `CliffWall` (druh, body osy čela se směrem dolů,
  poloviční šířkou pásu, převýšením a stálým číslem `key`, výška čela, délka); dotazy
  `cliffQueryOf(l).at(x, z)` (napříč, podíl pásu, váha podél stěny). Výška čela
  `cliffFaceHeight` = 83 % převýšení, nejvýš 40 m (`profile.maxFaceM`), šířka 35 % výšky v mezích
  3–12 m. **Vysoká stěna** (`CLIFF_WALLS.tall`, Martin 30. 11. 2026: „Skalní stěny vypadají fakt
  divně“ – v hlubokém údolí byla každá stráň řadou desek po 150 m s čelem 15 m mezi strmým lesem):
  pás údolí s převýšením nad 18 m je stěnou jen na strmém svahu (`steepBand` – některý úsek 30 m
  stoupá aspoň `minSlope` 0,8 m na m, ≈ 39°), souvislý úsek se nedělí do 600 m, kratší než 100 m odpadne (vysoké úzké čelo by stálo jako sloup) a konce doznívají
  o 1,5 m na každý metr čela nad 15 m déle (`fadeOf` v `cliffQuery`). Mírná krajina (převýšení do
  18 m – všechny typy kromě skalní ostrožny v meandru) se tím nemění. Vrstva překážek 2 (`cliff-rocks.ts` – zdroj `cliffRock`,
  buňky od 100 000 podle `key`): na hraně řada výchozů (`rock-ridge`, nad 7 m i `rock-tower`),
  pod čelem suť; lom má výchozy lomu (`quarryRock`). `clearCliffFaces` – na čele nic (stromy,
  keře, kameny), na paseče lomu bez stromů a keřů (`CLEARED_KINDS`). **Sráz je skála** (Martin
  1. 12. 2026, design landscape.md – Sráz je skála): `steep.ts` – dvě meze: `STEEP_SLOPE`
     0,45 m/m – skála (vrstva překážek, pole lesa se srázem, scéna: textura a tvar skály,
     podrost); `CLIMB_SLOPE` 0,30 m/m – neprůchodný svah (Martin 2. 12. 2026) pro pěšiny
     (`buildPathTerrain`, i po zemních pracích – `earthworks.ts`; tím i pevné cesty a vozy)
     a pochod války a výpravy (`march-terrain.ts` – `BASE_STEEP`, tím `marchGrid`, přechod okrajem
     a `crossesTo` v e2e) a čtverec vinice (`maxSlopeIn`). **Svah ke slunci** (wine.md – Jižní
     svah): `sun-slope.ts` – `sunSlopeAt` (sklon jako `slopeAtGrid` a spád ke slunci z `SUN_RAYS`
     jako `buildRelief`) a `maxSlopeIn`; jen čte výšky, generátor ho nevolá (víc v
     `docs/code/village-wine.md`). Prémiové krajiny na kostře mez čtou jen v nájezdu k brodu (níž);
     `premium/relief.ts` zmiňuje `STEEP_SLOPE` jen v popisu skály na čele ostrožny. **Nájezd
     k brodu** (design landscape.md – Nájezd k brodu): `premium/ford-ramp.ts` – `rampFords`
     (průchod s `PremiumPass.fordRamps` – typy na kostře ve `water.ts` a `mountain-pass.ts`;
     volá ho `generate.ts` po `keepWetlands`, před `finishTerrain`): brody = úseky mělkých bodů
     toků (potok, přítok, řeky; voda brodu = vodní políčka s nejbližším bodem v úseku), mřížka
     sklonu se schůdností (`CLIMB_SLOPE`), schůdné oblasti a břehy (souš mezi vodou) jako
     komponenty; kde žádný bod souše velkého břehu (`FORD_RAMP.minAreaShare`) u brodu neleží ve
     velké schůdné oblasti, `carveRamp` – Dijkstra po políčkách břehu od vody brodu (krok dražší
     s výškou nad brodem, `heightPenaltyM`) k nejbližšímu políčku velké schůdné oblasti, kam se
     vystoupá sklonem `grade`; cesta dostane výšku plynule, sousedé nejvýš `sideM` od ní.
     Kontrola typu: `fordAccessFailure` (v `checkPremium`, jen typy s `fordRamps` –
     `premiumFordRamps`) – ze vsi pěšky (schůdné body a brody) ke každému brodu z obou velkých
     břehů (`ford-bank`) a na střed každé ostrožny (`plateau`). `SlopeGround` – sklon počítají
     funkce `steep.ts` i z terénu před hotovou krajinou. `slopeGridHeight` (výška
     bodu mřížky pěšin – bilineárně, `SLOPE_GRID_PER_TILE` 4; pěšiny ji používají přímo),
     `slopeAtGrid` (středové rozdíly), `slopeAtWorld` / `isSteepAt` (nejbližší bod mřížky = buňka
     pěšin). Vrstva překážek 2: `clearSteepSlopes` (`cliff-rocks.ts`, po `clearCliffFaces`) – na
     srázu bez `CLEARED_KINDS` (stromy, mladé stromy, souše, padlé, pařezy, keře), kameny zůstanou;
     verze 1 beze změny. **Okraj lesa na hraně srázu** (Martin 1. 12. 2026): pole lesa vrstvy 2 je
     `buildForestField(l, { steepEdge: true })` – `withSteepEdge` (`forest-field.ts`): sklon
     `slopeGrid` (`steep.ts` – výšky bodů mřížky naráz, hodnoty = `slopeAtGrid`) bilineárně do bodu
     pole, znaménková vzdálenost od úrovně `STEEP_SLOPE`, pole = menší z (les, sráz −
     `STEEP_EDGE_M` 4 m); bez srázu pole beze změny, mezipaměť `steepFieldCache` podle povrchu se
     shodou výšek. `scatterContext` ho bere pro verzi 2 jako `ctx.field` (okraj, skladba,
     impostory, borovice, mladé stromy, souše, keře), scéna přes `obstacleForestField(landscape)`.
     Skály (`stone()`, výchozy v `rocks-shrubs.ts`) a stromy v loukách (`meadow-trees.ts`) berou
     `ctx.plainField` (jen z políček) a výchozy měří odstup od borovic spočtených z něj
     (`rockPines` v `obstacleGroups`) – balvany a výchozy blokují pěšiny i pochod
     (`obstacleBlockRadiusM`), skály se proto nemění. Pěšiny (`buildPathTerrain` –
     `PATH_FOREST_EDGE`, `forestWalkM`) a válka (`dense-forest.ts`) dál pole jen z políček. Čas:
     pole +≈ 33 ms, rozmisťovače +19–35 ms (≈ +12 % vrstvy překážek). Scéna (scene.md –
     Skalní stěny): skála plně od meze, podrost na srázu ne. `cliffClearingOf(l).at(x, z)`
     – holé místo u stěny: metry od okraje čela, u lomu od okraje paseky (`CLIFF_WALLS.quarry.clearing`
     – 12 m za hranou, 20 m před úpatím, okraj ± 3 m podle `detSin` podél stěny; dotaz na lom sáhne
     20 m za pás stěny – `CLEARING_REACH_M`), váha podél stěny; vrstva překážek i plocha korun lesa
     ve scéně. Terasa říční nivy (`GENTLE_PROMONTORIES` – `floodplain-terrace`) stěnu nemá: čelo se
     přeskočí a `allowed` odmítne pás v terase a `terraceM` 90 m kolem – celý mírný svah a šíje až
     do nivy (`Rules.terraces`). **Masiv skalní ostrožny v meandru** (`ROCK_BY_RIVER`, Martin
  1. 12. 2026: „Ta rovná skalní stěna v českých podmínkách vypadá divně.“): místo oblouku čela
         `massifWalls` – obvod plochy (`promontoryRing`, společný s `promontoryWall`) od strany šíje
         dokola, bez bodů víc než `backShare` poloměru za středem k šíji; pás `bandM` 75 m pod hranou
         s převýšením aspoň `minRiseM` 12 m jen na strmém svahu (`BandRule.steep` – úsek 15 m aspoň
         0,6 m na m; `steepBand` bere okno a sklon parametrem), stěny 45–150 m (`runsToWalls`
         s `lengthM`) s mezerou `valley.gapM`, klíče od `KEY.massif` 62 000. Stěny údolí s horním koncem
         pásu v obrysu rozšířeném o `topGapM` 45 m odpadnou (`underMassif`, `Rules.massifs`). Scéna:
         scene.md – Skalní stěny. Testy `cliff-walls.test.ts`.

- **Rokle a strže** (landscape.md – Rokle a strže, terén 2, 29. 11. 2026 – `gullies.ts`, jen
  server): `carveGullies` (čistá funkce – výšky, voda, místo pro vesnici, zakázaná políčka a náhoda
  `deriveSeed(seed, 'gullies')`) po skalách u potoka v `generateTerrain` i `generateSkeletonTerrain`
  (mapy s řekou). Náhodný bod → spádnice od hřbetu k úpatí (`trace`, bilineárně, krok 1 políčko);
  svah aspoň 10 políček s průměrným spádem 6–35 % dostane strž na spodním konci (`planGully` –
  hloubka roste k půlce, k ústí se vynoří tak, aby dno stále klesalo o `bedDropM`), `carve` dno
  1 políčko a stěny (o hloubku níž, ne pod dno; kde by stěna byla strmější než `wallStepM`
  na políčko, ustoupí – jinak by ji scéna kreslila jako schod, `render-surface.test.ts`),
  `depositFan` náplavový kužel za ústím (ne nad dno ústí). Odstupy a čísla v `GULLIES`;
  zakázaná políčka `gullyBlockedCells` – obdélník kolem ostrožny. Stezka kostry zakázaná být
  nemusí – trasa (`skeletonRoute`) se hledá z hotové krajiny a strmé stěny obchází; výřez jen se
  stezkou dá dál terén suché mapy. Osy a hloubky v `Terrain.gullies` (do krajiny nejdou – výšky
  je už mají), políčka strže `gullyFootprint` (`stream-rocks.test.ts` je vynechá). Terén 1 bit
  po bitu bez strží. Testy `gullies.test.ts`.

- **Slepá ramena a ostrůvky** (landscape.md – Slepá ramena a ostrůvky, 17. 12. 2026 –
  `skeleton/side-arms.ts`, čísla `SIDE_ARMS`, jen server): `addSideArms` běží v `riverTerrain` po
  potoku, vsi a stržích, před mokřady, jen terén 2 bez voleb `floodplain` a `incised`; vlastní seed
  (`side-arms`), ostatní losy se neposunou. `tryOxbow` – srpek (`crescent`) v místě, kde hladina
  řeky podél něj klesne nejvýš o `calmDropM`; `tryIsland` – užší rameno vedle rovného úseku,
  `enclosedCells` najde uzavřenou souš a zvedne ji nad hladinu. Obojí ryje `carveRiver` se stálým
  dnem. Odstupy `keepoutsOf` (ves, brody, soutoky, potok, okraj, ostrožny, strže, stěna hor;
  u soutoku dvou toků `SKELETON_MAP.tributaryArmCells` od ústí). Osy jdou za řeky do
  `Landscape.rivers`, druh v `riverArms`: `cutoff` (stojatá voda – `OXBOW_COURSE`, není v síti
  plavby `river-route.ts`) a `island`; mokrá louka kolem slepého ramene je `Wetland` bez tůněk.
- **Mokřady v nivě a prameniště** (landscape.md – Jezírka, mokřady a prameniště, terén 2, 29. 11. 2026 – `wetlands.ts`, jen server): `placeWetlands` (čistá funkce – výšky, voda, místo pro
  vesnici, brody, zakázaná políčka a náhoda `deriveSeed(seed, 'wetlands')`) po stržích
  v `generateTerrain` i `generateSkeletonTerrain`. Hladina = dno nejbližší vody + `WATER_DEPTH_M`
  (`nearestWaterLevel`, krok po 8 sousedech). **Mokřad:** z náhodného políčka rovného dna údolí
  (`isFloor` – do 10 políček od vody, nejvýš 2 m nad hladinou, spád do 6 %, 150–600 m od vsi) roste
  souvislá mokrá louka (`growWetland`, 9–44 políček), 1–3 tůňky uvnitř ní aspoň 2 políčka od vody.
  **Prameniště:** úpatí (`isFoot` – 3–14 políček od vody, 0,8–10 m nad hladinou, spád do 6 %, svah
  nad ním aspoň 6 %), stružka nejstrmějším spádem (`traceRivulet`) do vody toku. Tůňka (`dig`) =
  políčko vody s dnem pod nejnižším sousedem; mokrá louka a stružka vodou nejsou. Odstupy a čísla
  v `WETLANDS`; zakázaná políčka `wetlandBlockedCells` (ostrožny jako u strží + políčka strží), brody
  = mělčiny os (`withStreamFord`, u kostry i řeky). Data `Terrain.wetlands` / `springs` →
  `Landscape.wetlands` / `springs` (přenos JSON – `landscape-transfer.ts`), `wetlandsOf`,
  `springsOf`, `pondMaskOf` (tůňky), `wetMaskOf` (louka, tůňky, stružky), `flowingWater` (voda bez
  tůněk). **Kdo s tím počítá:** vegetace 2 nechá mokrou louku loukou; síť pěšin bere tůňku jako
  vodu bez brodu (`buildPathTerrain` – osa potoka o ní neví), suchý břeh u ní je místo pro vodu;
  pole, stavby a ryby berou tůňku jako každou vodu (povrch voda). Průchod prémiového typu, který
  terén mění: `keepWetlands` (v `premiumLayers`) – mokřad nebo prameniště, kde průchod změnil výšku
  (mimo posun celé krajiny) nebo přidal vodu, zmizí a tůňka se zasype; masivy, lom a naleziště
  u břehu (`planInputOf*`, `relief.ts`) se řídí `flowingWater`, stezky prémií mokřady obchází
  (`wetMaskOf`). Testy `wetlands.test.ts`; `stream-rocks.test.ts` tůňky vynechá.
  Scéna: `premium-sites-layout.ts` – `wetlandPools` (plochá hladina na nejnižším místě kruhu 9 m
  kolem prohlubně, terén nad ní tvoří břeh; voda ve stružce), `wetlandDecals` (bahnitý břeh kolem
  tůněk, stružka jako u posvátného pramene), `wetlandDecor` (rákosí a orobinec na mokré louce);
  kreslí `PremiumSites` i bez prémiového typu.

- **Brod na každé mapě s potokem** (landscape.md – Brod na každé mapě s potokem, 14. 11. 2026):
  brod sítě pěšin (`PATH_FORD`, `paths/terrain.ts` – `FORD`) je mělčina potoka nebo řeky
  (`StreamPoint.shallow` ≥ 0,55 nejbližšího místa osy, jako brod pochodu války) – šířka
  nerozhoduje (dřívější mez poloviční šířky 2,4 m nesplnila žádná mělčina, potok má aspoň 4,8 m,
  mělčina 13–17 m). Potok bez mělčiny (≈ 1 z 10 map soutoku (a dřívější přirozené pevnosti) – smyčka nebo
  konec u řeky ji vzaly) dostane jednu v `assemble` (`generate.ts`, jen terén 2 – terén 1 bit po
  bitu jako dřív): `withStreamFord` (`stream-ford.ts`) – body do `SHALLOW_LENGTH` podél toku od
  bodu osy nejblíž středu mapy, bez tůně (`POOL_HALF_WIDTH`) a dál než `FORD_PROMONTORY_GAP`
  (4 políčka) od obrysu ostrožny; šířky, voda a terén zůstanou, bez losu. Potok s mělčinou je
  tentýž objekt – zlaté otisky krajin a překážek se nezměnily. Brody celé mapy:
  `landscapeFordSpots` (`paths/terrain.ts`, mezipaměť podle krajiny). Testy `stream-ford.test.ts`,
  `landscape-fords.test.ts`.
  **Brod stezky** (design landscape.md – Brod stezky, návrh Clauda 7. 12. 2026): `assemble` vrací
  `withTrailFords` (`skeleton/trail-fords.ts`) – mapa z kostry se stezkou bez prémiového typu:
  `withFordsAtCrossings` najde průsečíky úseků trasy (`skeletonFeaturesOf(l).route.legs`) s osou
  potoka i přítoku a body osy do `SHALLOW_LENGTH` podél toku od nich označí `shallow` (šířky, voda
  a terén zůstanou). Trasa na mělčinách potoka nezávisí, nová krajina dostane tytéž prvky kostry
  (`shareSkeletonFeatures`). Bez toho vedla cesta stezky a karavana ve scéně metr hlubokým korytem
  (Cestice). Testy `trail-fords.test.ts`, ve scéně `trail-ford-water.test.ts`.

- **Seed krajiny z políčka světa:** nová mapa (`enterGame`, `targetSettlement`) bere seed z
  `cellLandscapeSeed(worldSeed, cell)` (`domain/world/cell-seed.ts`) – odvozený seed
  zúžený do rozsahu sloupce `landscape_seed` (int32 s rezervou na pokusy); `generateAcceptedLandscape`
  dál hledá přijatý pokus a ukládá se jeho seed. Seed světa je `WORLD_SEED` (env, `worldSeed()` v
  `packages/server/src/world.ts`, výchozí `DEFAULT_WORLD_SEED` pro vývoj) – po ostrém spuštění se
  nesmí změnit; `SeedSource` zůstává jen pro seedy vsí a jmen.
- **Uložené sídlo nese seed přijatého pokusu** a jeho krajina se generuje přes
  `generateLandscapeAttempt` bez kontroly pásma. Změna pásma (`band.ts`) proto platí jen pro nová
  sídla. **Po ostrém spuštění** se existující vrstva nesmí změnit (přepsala by krajiny hráčů) –
  nová verze vrstvy, nebo nová vrstva.

- **Use-case** `enterGame` (sídelní sídlo hráče, atomicky přes unikátní index); ve webu
  `enterGameForPlayer` v `lib/game.ts`. Restart hry (`restartGame`, viz Ves – Hlad a vymření)
  sídla archivuje (`settlement.archived_at`, `is_seat` false) – port vrací jen aktivní sídla. Krajinu generuje server, do prohlížeče jde zakódovaná
  (`lib/landscape-transfer.ts`, přesnost = `transferPrecision`).

- **Stromy, keře a kameny jsou herní data** – vrstva překážek
  (`packages/game/src/domain/landscape/obstacles/`, fields.md – Překážky jsou herní data):
  `obstaclesOf(landscape)` = líně generovaná vrstva (seed `landscape.obstacleLayer`, verze
  `LayerVersions.obstacles`), sloupce typovaných polí (`id`, `x`, `z`, `kind`, `look`,
  `rotation`, `scale`, `impostor`) + index po políčkách (`obstaclesInTile`, `obstaclesNear`,
  `obstacleIndex` půlením). Druhy = řádky tabulky cen: `tree`, `youngTree`, `snag`,
  `fallenTree`, `stump`, `shrub`, `stone`, `boulder`, `outcrop`. **Id je stabilní**: zdroj
  (rozmisťovač) × 2²² + buňka jeho mřížky × 8 + pořadí ve skupině (`obstacleId`). Generuje ji
  server (mezipaměť podle objektu krajiny – s LRU krajin) **i prohlížeč** ze stejné funkce
  (≈ 250–350 ms, přenos by byl ≈ 470 kB gzip): vstupem je krajina s přesností prohlížeče
  a jen deterministická matematika (`det-math.ts` – žádné Math.sin/cos/atan2/hypot, liší se
  mezi enginy – v souborech vrstvy je **hlídá ESLint**, i mocninu `**`). Test
  v `landscape-transfer.test.ts` ověřuje, že prohlížeč dostane bit po bitu serverovou vrstvu –
  **dokazuje to ale jen shodu ve V8** (Node = Chrome); u Firefoxu a Safari shodu drží jen to,
  že vrstva používá výhradně přesně zaokrouhlované operace. Zlatý otisk vrstvy (3 seedy,
  `obstacles.test.ts`) spadne při jakékoli změně. **Novou verzi vrstvy překážek po ostrém
  spuštění vyžaduje změna čehokoli, na čem stojí:** rozmisťovače (`landscape/obstacles/`), pole lesa (`forest-field.ts` – pochod z něj bere hustý les: vnitřek lesa dál než `WAR.march.denseForestM` = 10 m od okraje, `war/dense-forest.ts`, forest.md – Hustý les; na mřížce pochodu 2,5 m je neprůchozí kromě průseků pevných cest a stezky krajiny – `war/march-grid.ts`, code/war.md – Pohyb vojska – Mřížka; krajina bez lesního políčka pole lesa pro pochod nestaví; **pokračování zemské stezky na sousední mapě** – `war/trail-continuation.ts`, village-trade.md – není vrstva krajiny, překážek ani kostry: odvodí se za běhu z hotové krajiny, vrstvy překážek, souhrnů sousedních vsí a branky dvorce a nikam se neukládá, zlaté otisky krajiny, překážek i kostry se nemění), osa potoka ve světě
  (`stream-geometry.ts`), tvar terénu (`relief.ts`, `SUN_RAYS`), `det-math.ts`,
  `transferPrecision` i přesnost kodéru ve webu (`landscape-transfer.ts`: výšky na cm, osa
  potoka ve Float32), pomocné funkce `world.ts`, `deriveSeed` a `createRandom`, verze
  `simplex-noise` (připnutá bez stříšky), číslování `OBSTACLE_SOURCES` (id) a
  `VILLAGE_CLEARING_TILES` – a samozřejmě generátor krajiny, ze které vrstva vychází.
  Pozor: `streamCenterline` (`deriveFlow`) řídí i vzhled vody a zvuk potoka – ladění vody
  přes osu potoka mění i vrstvu (vzhledovou část pak oddělit).

- **Prémiové krajiny** ([premium-landscapes.md](docs/design/premium-landscapes.md)): typ prémie
  (`PremiumType` – jen 4 typy na kostře: průsmyk, niva, Skalní meandr, soutok; katalog
  `premium/catalog.ts`, uložený zaniklý typ `premiumTypeOf` → null) je třetí vstup generátoru –
  `generateLandscapeAttempt(seed, versions, premium?, skeleton?, assets?)` a
  `generateAcceptedLandscape(seed, versions?, premium?, skeleton?, assets?)`; bez typu i assetů bit
  po bitu jako dřív (zlaté otisky i s třetím parametrem `undefined`). Průchod typu (`PremiumPass` v `premium/generate.ts` – úpravy terénu, vegetace
  a úrodnosti s vlastním seedem `deriveSeed(seed, 'premium')` a hledání prvků `sites`) se
  zapisuje do `PREMIUM_PASSES`; typ bez průchodu nemá prvky a pásmem neprojde. Verze průchodu
  `LayerVersions.premium` (`PREMIUM_LAYER_VERSION` = 2, chybí = 1 – průchod 2 viz Prémie na
  kostře níž), krajina nese
  `Landscape.premium`. Prvky `premiumFeaturesOf(landscape)` – čistá funkce krajiny s přesností
  prohlížeče, mezipaměť podle objektu jako `obstaclesOf`; složka `premium/` je v deterministické
  vrstvě (ESLint). Kontrola typu `checkPremium` (prvek existuje, obrys ani osa nezasahuje do
  120 m od místa vsi – `PREMIUM_VILLAGE_CLEARANCE_M`, stezka smí k okraji; typy na kostře i přístup
  pěšky k brodům a na plošinu – `fordAccessFailure`, výš u Sráz je skála) je součástí
  `checkBand` – počítá se až u pokusu, který jinak prošel, selhání `premium-<důvod>`. Přenos do
  prohlížeče nese typ (`LandscapeTransfer.premium`). Test pásma po typech (300 seedů, ≥ 95 %,
  `premium/__tests__/type-band.ts` – skupina typů má vlastní soubor, ostatní
  `generate.test.ts`) se typu zapne sám, až má průchod. Druhy prvků lesa
  (`PREMIUM_LAND_KINDS` – honitba, brtě) okruh vsi nemají. Pásmo s typem:
  `generateAcceptedLandscape` měří celé pásmo na průměrné krajině pokusu (vrstvy před průchodem),
  `checkBand` na prémiové krajině jen dolní meze a kontrolu typu; průchod dostane vlastní kopie
  vrstev. **Assety** (premium-landscapes.md – Kalibrace; `premium/assets.ts`): `PremiumAsset`
  (`gold`, `gold-placers`, `iron-ore`, `clay`, `bee-trees`, `hunting-ground`, `quarry` – dřívější
  typy na suché mapě), krajina nese seznam `Landscape.assets` (`PlacedPremiumAsset` – asset
  a velikost, jednotka v `PREMIUM_ASSET_INFO`: podíl ložiska zlata, počet brtí – vejde se při
  `minBeeTrees`, nejvýš náplavů); generátor ho odvodí z typu (`PROVISIONAL_ASSETS` do kalibrace –
  průsmyk své horské assety, ostatní žádné), sídlo ho neukládá, přenos do prohlížeče ho nese.
  `hasPremiumAsset(l, asset)` / `premiumAssetSize` – rozmisťovače se ptají na seznam, ne na typ
  (`beeTreeSpots`, `quarryPlanOf`, `goldDepositOf`, `passClearingsOf`). Pravidlo místa
  (`premium/asset-passes.ts` – `assetPassOf`): na průsmyku vlastní (`PASS_ASSET_PASSES`
  v `mountain-pass.ts` – kopce průsmyku, stezka nesmí vést přes naleziště), jinde pravidlo
  dřívějšího typu (`DEPOSIT_ASSET_PASSES`, `SOIL_FOREST_ASSET_PASSES`, `WATER_ASSET_PASSES`);
  průchod assetu má stejné kroky jako průchod typu a `premiumGeneration` je skládá za průchod typu.
  Asset, který se nevejde (`premiumAssetSitesOf` null nebo zasahuje do okruhu vsi –
  `missingPremiumAssets`), generátor vynechá a vrstvy pokusu spočítá znovu bez něj
  (`premiumLandscape`); assety bez typu položí na průměrnou mapu (testy, vývojová stránka – pásmo
  jen dolními mezemi). Prvky `premiumFeaturesOf` = prvky typu (`premiumTypeSitesOf`) a assetů
  v pořadí seznamu. **Černozem** (`premium/soil-forest.ts` – `CHERNOZEM`): niva
  `chernozemEverywhere` (+15 na celé souši), Skalní meandr a soutok `chernozemFlat` (sklon nejvýš
  0,05 mimo plošinu ostrožny – `spurPlateauMask`), průsmyk nic. Lužní les a doubravy patří k nivě
  (`hasOakForest`), honitba (`gameFurs`) mění vegetaci, brtě (`beeTreeSpots`, zdroj překážek
  `beeTree`, kolem 6,5 m volno) v `premium/trees.ts` čtou rozmisťovače překážek. Obrysy prvků
  `premium/geometry.ts` (`cellsOutline`, `circleOutline`); úklid drobných skvrn povrchu je
  v `patches.ts` (sdílí ho vegetace). **Typy vody** (`premium/water.ts`, landscape.md – Typy
  vody): řeka (`premium/river.ts` – `addConfluence` pro soutok verze 1 – zkusí až `CONFLUENCE.junctionTries` 12 míst soutoku na potoce) je
  průchod terénu – nový tok vedle potoka, šířka aspoň 1,5× medián
  potoka téže mapy v mezích 25–45 m (`RIVER.width`, `riverMinWidthM`), osa `Landscape.river`
  ve tvaru osy potoka (`Terrain.river`, přenos `LandscapeTransfer.river` / `riverBanks`,
  `transferPrecision`), ostrožna nad soutokem je `Promontory` druhu `confluence` (ostrožna v ústí horského průsmyku `mountain-pass` – `PASS_HILL` v `relief.ts`,
  terasa říční nivy `floodplain-terrace` – `premium/river-floodplain.ts`). Osa řeky `riverCenterline(l)`, osa všech vod `watersCenterline(l)` (nejbližší
  místo potoka i řek, body osy potoka) – podle ní rozmisťovače překážek a terén pěšin, krajina bez
  řeky má přesně `streamCenterline` (víc řek kostry – Osa vod víc řek níž). Náplavy zlatonosného
  potoka (`goldPlacerSites`) jen označí místa v krajině. Typ, který mění terén, nepočítá průměrné vrstvy
  zbytečně: uložené sídlo každou vrstvu jednou, přijetí terén jednou (průchodu kopie
  `cloneTerrain`) – hlídá `premium/__tests__/attempt-layers.test.ts`. Osa řeky nemá tůně a teče
  aspoň rychlostí 0,5 (`RIVER_COURSE` – řeka 25–45 m by s prahy tůní potoka vyšla jako stojatá
  voda), mezipaměť podle objektu; `nearestWaterPair` = dotaz osy vod i s tím, jestli je místo na
  řece (scéna hloubí řece hlubší koryto). Stezky od okraje k okraji (brod, průsmyk) sdílí `premium/route.ts`
  (`routeLeg`, `villageBypass`, `trailCellCost`, `smoothLine`, `lineToEdges`). **Typy reliéfu
  a nalezišť** (landscape.md – Typy reliéfu a nalezišť): kde prvek leží, je čistá funkce vody
  a místa vsi (`PlanInput` z terénu i z hotové krajiny – `planInputOfTerrain` / `planInputOf`;
  `passPlan`, `quarryPlan` – na mapě s ostrožnou nad řekou i z ostrožen, obecně `pickSite`;
  ložisko zlata `goldPlan` i z výšek),
  terén mění jen server
  (`reliefKeep` – rovina vsi a okolí vody beze změny). `premium/relief.ts`: horský průsmyk
  (jedna strana průsmyku s potokem jako Vlára nebo Všerubský průsmyk s Koubou – návrh Clauda 29. 11. 2026): **terén typu** (`PremiumPass.terrainOptions` = `PASS_STREAM`, terrain.ts –
  `TerrainOptions.passStream`, `PassStreamOptions`): `passStreamRoute` losuje stranu a místo
  pramene jako průměrná krajina (levý nebo horní okraj; na kostře `start` od bodu stezky), terén
  k okraji průlomu stoupá o `riseM` na `rampCells` políček (`passRamp` – dno údolí klesá ke vsi
  o 2–5 %), potok pramení na okraji, `straightCells` teče kolmo do mapy (`edgeIndex`, `extraCost`)
  a dál `routeStream` s cílem na protější straně; ves `chooseVillageSite` jen `villageEdgeCells`
  od okraje (`villageAllowed`). Náběh nese terén (`Terrain.tilt`) a úrodnost ho nepočítá
  (`computeFertility` – svahy i výška bez něj). Plán `PassPlan` (strana, bod stezky `t`, pramen
  `source`, jiné body stezky `ports`) je čistá funkce vody, vsi a pramene (`PassInput` –
  `passInputOf` / `passInputOfTerrain`, pramen = první bod osy na okraji – `sourceEdge`): `passPlan`
  dá bod stezky `trailGapCells` vedle pramene na straně vsi (`landRegion`), null = pramen uvnitř
  mapy nebo ves u okraje (`villageFar`). `sculptPass`: dva masivy podél celého okraje – výška na
  okraji `edgeRiseM` nad hladinou pramene (vlna `waveCells`), do mapy `massProfile` (rovnoměrný
  svah se zaobleným hřbetem a úpatím `massRound`) na hloubku `depthCellsPerM` × výška (svah
  ≈ 0,19 m/m, rozsochy `spurShare`),
  boční údolíčka `gully…` (u úpatí nejhlubší, k okraji mizí), před loukami vsi masiv celý nižší
  a kratší (`massAt` – `room`); u bočních okrajů vlny stojí (`cornerCells`) a masiv roste z terénu
  sloupce `cornerCells` od okraje; stropy `smoothMin`: stěny údolí `wallSlope` od vody potoka
  (dno `floorCells` → `floorWideCells`, úpatí `wallFootCells`) a od jiných bodů stezky kostry
  (`ports`), svahy k loukám `capSlope`; šum `warpCells`, drsnost `roughM` (u okraje nic). Údolí
  bez kaňonu (Martin 2. 12. 2026: „česká údolí nebývají tak strmé kaňony“): stěny údolí 0,24 m/m,
  svahy k loukám 0,22, dno 5 → 9 políček od vody, masivy 75–115 m, svahy masivů a předhůří
  většinou do 0,25 m/m (scéna je kreslí převýšené ×3).
  **Předhůří** (Martin 30. 11. 2026 – krajina se zvedá postupně, `PASS_FOOTHILLS`, náhoda
  `deriveSeed(seed, 'pass-foothills')`, ostatní los beze změny): v téže smyčce `foothillAt` – oblé
  pahorky ze šumu (vlna `waveCells`, dno sníženin `floorShare`), obálka od `heightM[0]` na vnější
  mezi k `heightM[1]` u úpatí masivu (roste o rozdíl na `reachCells` políček, pod masivem dál),
  předhůří sahá `reachCells` za úpatí (mez zvlní `warpCells`), před loukami vsi jen do `room`
  (`massAt` – tam nízké nebo žádné); u každé vody a u `ports` nic do `waterCells` (úrodná půda
  u vody zůstane, údolí potoka široké), boční údolíčka pokračují mezi pahorky (`gullyAt`),
  u bočních okrajů v pásu masivu nic (roh bez pruhů); na všech třech mezích (voda, mez předhůří,
  roh) končí pahorky oblým svahem nejvýš `fadeSlope` (strop od meze s vydutým úpatím
  `fadeFootCells` – dřív `smoothstep` až 0,5 m/m); s masivem splyne
  `smoothMax`, pak stejné stropy (stěny údolí, svahy k loukám) a drsnost. Nakonec
  průběžné maximum k okraji: v pásu `edgeBandCells` u okraje průlomu i v rozích k bočnímu okraji
  terén k okraji neklesá (mimo údolí – sloupce `breachCells` od vody nebo bodu stezky, políčka
  `valleyCells` od vody). Kontrola typu `passSite`: oba masivy (pás `massBandCells` u okraje,
  `massGapCells` od pramene a bodu stezky) ≥ `minRiseM` nad dnem průlomu, prvek `pass` = bod
  stezky 2 políčka od okraje s osou vrchol masivu – průlom – vrchol druhého; stezka `passRoute`
  od bodu stezky na okraji údolím k obejití vsi a dál k okraji za vsí (`route`, do
  `routeBreachCells` od průlomu; plošinu ostrožny obchází – `spurPlateauMask`). **Ostrožna
  v ústí** (Martin 30. 11. 2026, `addPassHill` po `sculptPass`, náhoda `deriveSeed(seed,
'pass-hill')`, tvar masivů se nemění): ostrožna `SPUR` druhu `mountain-pass` (`SpurPlan` ze
  `river.ts` – `spurFit`, `addSkeletonSpur` se `sculpted`; hřbet za šíjí `SpurPlan.ridgeFallM`
  = `saddleFallM`), plošina `PASS_HILL.heightM` 30–60 m nad hladinou nejbližšího bodu potoka
  (losovaná napřed, pak po `heightStepM` výš i níž). Tvar vlastní (`PassHill`, `passHillShape`,
  `sculptPassHill`, `placePassHill` – Martin 2. 12. 2026: „česká údolí nebývají tak strmé
  kaňony“): oblé zalesněné boky `flankFallM` 4 m na políčko s oblou hranou `rimCells`
  (`hillDrop`), skála `rockM` 8–15 m se spádem `faceFallM` 10 m na políčko jen nahoře na čele
  k nejbližšímu bodu osy potoka (`rockCos`), pod ní zase bok; vyšší terén kolem plošiny (úpatí
  masivu) sníží na svah jako bok – plošina zahloubená do svahu bez kolmé stěny. Hledá se od
  bodu osy nejblíž vsi proti proudu po políčku, na straně potoka se vsí (`landRegion`), šíje kolmo
  na potok nebo natočená proti proudu (`turnDeg` 0–75°), střed od dna údolí až `backCells` 12 dál;
  plošina od vody aspoň `floorWideCells` + skála + `floorMarginCells`; dno údolí ani potok se
  nezvednou – `passHillFits` zkusí tvar na kopii výšek: boky nezvednou dno (do `floorWideCells` od
  toku – `flowingWater`) víc než `floorRaiseM` a u tůní a pramenišť terén víc než `waterSlope` na
  políčko od vody. Ostrožna smí stát dál od masivu jako kopec předhůří, **za šíjí je sedlo**
  (Martin 30. 11. 2026): `passSaddle` – hřbet od konce předhradí klesá `saddleFallM` do sedla
  `saddleM` pod plošinou a stoupá `saddleRiseM` na vyšší kopec `knobM` nad plošinou
  (`saddleCrestLine`, `saddleShape` – oblý vrchol `KNOB_ROUND_CELLS`); terén jen zvedne, kde je
  terén výš (masiv, kopec předhůří), je sedlo nebo vyšší terén v něm. Projde jen místo, kde
  nejnižší místo osy za šíjí, než osa vystoupá nad plošinu (na mapě), je `saddleDropM` 10–25 m pod
  plošinou (ne masiv hned za šíjí), pod středem plošiny je terén aspoň `massShare` výšky (napřed
  0,75 a 0,5 – na vyšším terénu méně úrodné půdy pod plošinou a boky, pak 0,25 – kopec předhůří)
  a ostrožna se sedlem nechá okraj nejvyšší (`passHillFits` – pás `edgeBandCells` a rohy do
  `cornerBandCells`); `'full'` před `'partial'`, hřbet do terénu `sculptSaddle`. Kontrola typu:
  prvek `promontory` (`promontorySite`, ≥ 4 ha) – bez něj pokus neprojde (průchod 1 napoprvé 60 %
  ze 40 seedů, průměr 1,57 pokusu – dřív bez předhůří a sedla 70 %, 1,43; úrodná políčka proti
  průměrné krajině medián −11,5 %, dřív −9,8 %). Bez předhůří vychází úspěšnost stejně – pokusy
  ubírá sedlo (ostrožna stojí níž, dál od masivu), ne předhůří. 2. 12. 2026 (údolí bez kaňonu,
  40 nezávislých vzorků): průchod 1 napoprvé 16, průměr 1,95 pokusu (předtím 18, 2,30), na kostře
  23, 1,73 (předtím 22, 1,90). Test `expectPassHill`
  (`site-checks.ts` – i sedlo za šíjí). Posvátná hora zanikla 2. 12. 2026
  (přirozená pevnost zrušena 1. 12. 2026 – nahradil ji Skalní meandr; zanikla i volba mezí
  ostrožny `terrainOptions.promontory`). Terén typu s `terrainOptions`
  (dnes horský průsmyk – `passStream`) se generuje znovu ze seedu terénu, přijetí tedy terén dvakrát).
  **Horské assety průsmyku** (premium-landscapes.md – Horské assety průsmyku, `premium/mountain-pass.ts`
  – průchody `MOUNTAIN_PASS_PASSES` a `SKELETON_MOUNTAIN_PASS_PASSES`, terén `sculptMountainPass`
  z `relief.ts`): rudiště, lom, malé ložisko zlata, honitba a brtě na kopcích průsmyku
  (`passHighland(passAssetInputOf(l))` – `PASS_ASSETS`: aspoň 10 m nad vsí, za loukami vsi, ≥ 8
  políček od toku, mimo plošinu a šíji ostrožny, na straně vsi; `anySide` obě strany, `woods`
  i u vsi a od 5 m – brtě). Lom `passQuarryPlan` (`PASS_QUARRY`, 550–1000 m, nejraději 700 m,
  čelem ke vsi, za potokem jen bez místa na straně vsi) se vylomí do svahu (`cutQuarry` – terén
  před hranou srovná na dno, jen snižuje) až po `keepWetlands` (`PremiumPass.finishTerrain`).
  Výšky čte jen na hraně a za ní a lepší skóre dává jen vyšší terén, takže z hotové krajiny vyjde
  stejné místo. Zlato `passGoldPlan` (`PASS_GOLD` – dál od vsi než lom, ≥ 14 políček od toku,
  sklon ≤ 0,3, třetina výchozů `GoldDeposit.share`), paseka a mělká půda sdílené s typem
  (`clearGoldDeposit`, `shallowGoldSoil`). Rudiště `PASS_IRON_ORE` (výchoz na svahu 450–850 m,
  nejblíž vsi; stezku při výběru nezná – paseka mění povrch dřív, než stezka vznikne, a stezka
  přes rudiště pokus odmítne `onRoute`; elipsa `IRON_ORE` podél vrstevnice; prvek nese `PremiumSite.outcrop` – scéna ho kreslí jako
  výchoz, ne bažinnou rudu). Honitba `passHuntingSite`
  (největší les za 600 m, který sahá na kopce na obou stranách – na straně vsi se 60 ha nevejde;
  bez mokřadu). Brtě `beeTreeSpots` v lesích kopců. Kontrola typu: všech pět assetů (brtí aspoň
  `MIN_BEE_TREES`), stezka nevede přes naleziště (`siteIntrudes`, 15 m). Lom a zlato z hotové
  krajiny jednou na objekt (`passDepositsOf`, z terénu `passDepositsOfTerrain`).
  **Paseky** (`Clearing` v `premium/deposits.ts`, jedna sdílená funkce `clearForest` pro povrch
  a `inClearingWorld` pro stromy a keře ve vrstvě překážek – `premiumRockClearing`): zlato kruh
  65 m louka / 55 m bez stromů (`GOLD_DEPOSIT`), rudiště kruh 50 m / 42 m (`PASS_IRON_ORE`),
  lom obdélník podél stěny od −8 do 72 m před hranou a ±130 m od osy (`PASS_QUARRY.clearingM`,
  `clearingHalfM`; povrch louka, stromy a keře pryč, kameny a suť zůstávají). `passClearings`
  skládá paseky rudiště a lomu z `PassDeposits`; samostatné typy je nemají (beze změny).
  `premium/deposits.ts`: lom ve skalní stěně (`quarry`), ložisko zlata (`deposit` – shluk zlatých
  výchozů na paseče, terén beze změny; místo `goldPlan` je čistá funkce vody, vsi a výšek
  s přesností prohlížeče – `goldPlanInputOf`, při generování `transferHeights`; paseka
  `vegetation`, mělká půda `fertility`), rudiště (`iron-ore`) a hliniště (`clay`) u potoka do
  500 m od vsi (jen místa). Skály lomu a ložiska ve vrstvě překážek (`obstacles/premium-rocks.ts`,
  zdroje `quarryRock` a `oreRock` – obyčejné kameny paseky `ORE_FIELD_STONE_MEMBER` scéna
  neodstíní, `premiumRockTint`); skupiny
  vrstvy jdou v pořadí zdrojů (`GROUP_ORDER` – chybějící skupina `ObstacleGroups` je chyba typu,
  `Exhaustive`), kolem prémiových překážek uvolní místo `mapGroups`. Rudiště a hliniště leží celé
  (obrys) do `maxDistanceM` od vsi. Okraj mapy masivy průsmyku prořízne (`sculptPass` – nejvyšší jsou na okraji a pokračují za něj i za boční okraje, stezka odchází průlomem; švy mezi mapami hráč nevidí). Úrodnost typů
  reliéfu (`PremiumPass.fertilityAverageMean`) počítá s průměrnou výškou souše průměrné krajiny
  pokusu (`computeFertility(…, meanHeight)`, `meanLandHeight`) – hora nezvedne úrodnost zbytku
  mapy; uložené sídlo horského průsmyku proto generuje terén dvakrát (vlastní terén typu
  a průměrný pro průměr). **Přidělení typu** (premium-landscapes.md – Kdo dostane jakou krajinu):
  `choosePremiumType(seed, counts)` (`premium/assign.ts`) – nejméně zastoupený typ, při shodě
  podle seedu krajiny (`allowed` omezí výběr na typy místa). `enterGame` dá sídelnímu sídlu
  verze `PREMIUM_SEAT_VERSIONS` (`premium: 2`, `application/world-seat.ts`): pozvaný místo a typ
  z `seatOnWorld` (`placeSeat` – typ kostry na svém místě kostry, ostatní na suché mapě; krajina ze
  seedu políčka a jeho výřezu, s řekou nebo stezkou i `skeleton: 1` – `cellSkeletonVersions`;
  výřez se ukládá u sídla); odříznutý jen typ bez kostry (`isolatedSeatType` – `SLOT_TYPES.dry`,
  výřez null). Shodu typů rozhodne seed hráče (`isolatedLandscapeSeed(worldSeed, hráč)`), typ
  hráče `lastPremiumType` (jen sídla s vsí nebo archivovaná) platí, když ho místo nabízí. Typ, který
  neprojde pásmem do `MAX_ATTEMPTS`, zkusí další okna seedů (+16, +32 – `PREMIUM_SEED_WINDOWS`);
  neprojde-li ani tak, `seatOnWorld` políčko vyřadí (`exclude`) a vybere znovu (nejvýš 8 políček –
  `SEAT_CANDIDATES`); `generate` je parametr (test podstrčí selhání). `seatSkeleton(worldSeed)` –
  výřez a místo po políčkách s pamětí (sdílená mezipaměť kostry) pro celé umisťování. Sídla
  s `premium: 1` (před Úlohou 13) zůstávají. Začít znovu jde přes `enterGame`. Vsi synů (`targetSettlement`
  na mapě světa i v místní mřížce), NPC rody a sídla z doby před prémiemi mají `premiumType` null
  (průměrná krajina); umístění odříznutého shluku typ ani krajinu nemění. Sloupce
  `settlement.premium_type` a `premium_owner_id` (hráč, kterému typ patří – převod sídla
  odúmrtí nebo postoupením ho nemění; z něj `lastPremiumType` i počty `premiumTypeCounts` po
  hráčích), migrace `0039_premium_type`. Krajina sídla jde vždy přes `settlementLandscape`
  (`LandscapeSource.landscapeOf(seed, verze, typ)`, klíč mezipaměti serveru s typem – assety
  se odvozují z typu, `PROVISIONAL_ASSETS`).
  Uložené sídlo se zaniklým typem (`settlement.premium_type` – dřívější typy na suché mapě,
  vyvýšenina nad brodem, posvátná hora; jen vývojová DB) se načte bez prémie (`premiumTypeOf` →
  null – průměrná krajina téhož seedu, bez pádu; adaptér `settlement-repository.ts`:
  `lastPremiumType` pak null, `premiumTypeCounts` zaniklé typy nepočítá).
  Krajina bez typu (NPC, Vlkov, dnešní hráči) prémiovým průchodem neprojde – zlaté otisky všech
  verzí i vrstvy překážek beze změny. **Vrstvu překážek krajiny s typem** mění i průchod typu
  (`premium/`), `patches.ts` a rozmisťovače `obstacles/bee-trees.ts` a `premium-rocks.ts` – po ostrém spuštění nová `PREMIUM_LAYER_VERSION`. Pochod války
  (`march-grid.ts`) čte osu všech vod (`watersCenterline`), loviště ryb vsi (`wildlife-land.ts`)
  i body řek (`riverCenterlines`). **Účinky typů „hned“** (premium-landscapes.md – Typy krajin,
  sloupec „Hned“; čísla `PREMIUM_EFFECTS` v `rules-premium.ts`) jdou přes existující mechaniky
  vsi – `village/core/premium-effects.ts` a `village/trade/premium-route.ts`, krajina bez typu ves nemění
  (zlaté otisky vsí): bohatá ruda a dobrá hlína (`premiumDugSpot`, `OreSite.rich` – rudiště
  a hliniště na prvku typu, polovina suroviny na kg výrobku – `dugMaterialFactor`, ložisko se
  nevyčerpá; village-crafts.md – assety `iron-ore` a `clay`), stezka
  kostry brodu a průsmyku (`withSkeletonRoute` ve `foundedState` – osa `route` jako vyšlapané pevné
  cesty bez hatě, lávky a průseku a hotová zemská stezka v obou směrech, kam vede; trade.md),
  zlatonosný potok (`goldPlacers` – náplavy v pořadí `goldPlacerSites`; rýžovník na nich rýžuje
  zlato, dokud se vyplácí – výnos klesá se zbytkem, `workPanner`, `choosePlacer`, `placerWorthPanning`, jen konečná chůze; village-crafts.md –
  Dílny zlata – asset `gold-placers`). Černozem působí sama přes krajinu. Sad na jižním svahu
  a posvátná místa prémie zanikly (premium-landscapes.md – Kalibrace, 2. 12. 2026).
- **Osa vod víc řek** (Úloha 7 plánu kostry; world-skeleton.md – Kde všude kostra působí): mapa
  z kostry má víc řek (`Landscape.rivers` – soutok), všechny řeky mapy dá `riversOf`.
  `riverCenterlines(l)` (`stream-geometry.ts`) – osa každé řeky zvlášť v pořadí `riversOf`
  (řeky kostry, pak řeka prémie), bez tůní a s proudem jako řeka prémie; řeka prémie se prodlouží
  k okraji na obou koncích jako dřív, řeka kostry jen na koncích u okraje (`edgeEnds` – pramen
  uvnitř mapy a ústí přítoku do osy hlavního toku ne, přítok by jinak vyčníval za protější břeh).
  `riverCenterline(l)` – všechny řeky dohromady (`nearest`/`nearestPair` přes všechny, při shodě
  dřívější; `points` = osa první řeky; jediná řeka = přesně její osa, krajina bez řeky null);
  `watersCenterline(l)` a `nearestWaterPair(potok, řeky, …)` tak počítají s potokem i všemi řekami
  (v soutoku dá dvojice místo z přítoku i hlavního toku). Přes osu vod jdou vrstva překážek, terén
  pěšin, pochod (`march-grid.ts` – i mapa s řekou bez potoka) a loviště ryb (`wildlife-land.ts`
  – bod nejbližší řeky, proud podle jejích bodů). **Přenos:** `transferPrecision` dá osy řek
  kostry ve Float32 (i s výškami stěn) jako osu řeky prémie; `LandscapeTransfer.rivers`
  (`RiverTransfer` – `axis` a `banks` po tocích, hlavní tok první) a `skeleton` (výřez beze
  změny – stezku kostry si prohlížeč spočítá sám); suchá mapa a prémie bez nich jako dřív. Testy
  `stream-geometry.test.ts` (soutok, pramen), `landscape-transfer.test.ts` (soutok – vrstva
  překážek bit po bitu), `march.test.ts` (řeky kostry jen přes brod), `wildlife-land.test.ts`.
- **Kostra světa na mapě** ([world-skeleton.md](docs/design/world-skeleton.md) – Mapa z kostry;
  `landscape/skeleton/`, deterministická vrstva v ESLint): výřez kostry (`SkeletonSlice`, body
  řek a stezek na okraji) je vstup generátoru mapy; řeka smí téct do všech stran, i na sever
  (vtok z jihu, výtok na severu – odvodnění nad maskou, výřez `sever` v pásmu
  `skeleton-band-river.test.ts`). Čísla mapy v `SKELETON_MAP`
  (`rules-map.ts` – soutok ≥ 20 políček od okraje, ústí potoka ≥ 20 od bodu řeky, pramen 40
  políček od výtoku, rovný úsek 6 políček kolmo od bodu okraje), tvar řeky z `RIVER`.
  `portTile(side, at, size)` (`ports-map.ts`) dá políčko bodu – sever = poslední řádek (+z),
  východ = poslední sloupec, `at` = x (N, S) nebo y (E, W). **Koryta** (Úloha 4 plánu kostry):
  `planRiverCourses(heights, size, slice, random)` (`river-course.ts`) – trasy `cheapestPath`
  s cenou jako `routeSideRiver` (nízká místa, přirážka u okraje): hlavní tok od nejširšího vtoku
  (u pramene od bodu uvnitř mapy) k výtoku, přítoky k políčku hlavního toku ≥ 20 od okraje
  (`joins`; hlavní tok u rohu mapy, který se od okraje na 20 políček nevzdálí – W 24 → S 24 –,
  přijme přítok v nejhlubším místě), přes rovné úseky jiných bodů trasa nevede; null = trasa
  nevede; u pramene `fromWidthM` = `SKELETON_MAP.sourceWidthM` (15 m, šířka potoka).
  `carveRiverCourses(terrain, plans, seed, { floodplainCells })` (`rivers.ts`) – na místě:
  `shapeChannel` s profilem šířky (lineárně vtok → výtok ± 10 %, v bodech okraje přesně; mez
  `RIVER.width.minM` jen od užšího konce – pramen začíná na 15 m a plynule se rozšíří),
  meandry výraznější než řeka prémie (`skeletonLook`: amplituda `meanderAmplitude` 3–5 políček,
  dlouhá vlna `RIVER.wave` × šířka / `meanderWidthM` 45 m v mezích 0,55–1; u dotyku sebe sama
  menší amplituda `meanderFallback` 65 % → 35 % → rovně), 1–2 brody (ne do 8 políček od soutoku,
  u hlavního toku 8 + 10 od soutoku podle trasy), `carveRiver` od políčka vtoku či pramene
  (`source`) bez ohledu na ves (`ignoreVillage` – ves se vybírá až po řekách). **Soutok**
  (`confluence`): přítok ústí do osy hlavního toku zhruba o průmět přiblížení níž po proudu,
  než k ní dovedla trasa (ne blíž okraji než `junctionEdgeCells`), posledních
  `junctionApproachCells` (10) vede rovně pod úhlem `junctionAngleDeg` 35–50° k ose v soutoku
  (soutok se vybere tak, aby začátek přiblížení nebyl u meandrujícího hlavního toku); trasa
  přítoku blíž k hlavnímu toku se zahodí. Dno přítoku nekončí pod dnem soutoku (`bedFloor`). Osy jdou do `Terrain.rivers` / `Landscape.rivers`
  (hlavní tok první), všechny řeky mapy dá `riversOf` (i řeku prémie `river`). Testy
  `skeleton/__tests__/river-course.test.ts` (rovně, ohyb, soutok, pramen na umělém svahu; úhel
  soutoku po proudu, meandry přítoku, šířka u pramene, determinismus).
  **Terén mapy s řekou** (Úloha 5): `generateSkeletonTerrain(seed, version, slice, options?)`
  (`skeleton/terrain.ts`; `options.floodplainCells` pro prémie na kostře) – výřez bez řeky dá
  `generateTerrain` beze změny; s řekou „řeka první“: `terrainStart` (šum, převýšení, sesypání –
  stejné losy jako suchá mapa) → náklon k výtoku (`SKELETON_MAP.tiltM` 8 m: podíl vzdálenosti
  od výtoku k součtu vzdáleností od výtoku a nejbližšího vtoku; u pramene roste od výtoku dál,
  nejvýš 2 × `tiltM`, ať potok k prameni teče z kopce – řeka tak má spád i se vtokem v nejnižším
  místě) → `planRiverCourses` + `carveRiverCourses` → potok mapy (`routeStream(…, goal)`: start
  na okraji ≥ 20 políček od bodů i vody řeky, zkouší se `streamStartTries` startů nejdál od řeky
  s losem; cíl souš hned u vody řeky, u pramene okolí počátku řeky; voda řeky neprůchozí, pás
  2 × `RIVER.streamGapCells` kolem ní dražší, po okraji mapy nevede; start musí být výš než ústí)
  → `chooseVillageSite(…, allowed)` ≥ `RIVER.villageMinCells` + 0,75 od os řek → ostrožna potoka
  (terén 2, smyčka ne k řece) → rovina kolem vsi bez zásahu do údolí řeky
  (`villageFlattenRiverCells` 3–11 políček od vody) → `carveStream(…, bedFloor)` s hladinou ústí
  rovnou hladině řeky → skály u potoka (voda řeky se netesá) → konec potoka do vody řeky
  (`joinStreamMouth`, `skeleton/stream-mouth.ts`, 19. 12. 2026: osa vod prodlouží konec potoka
  o políčko ve směru posledního úseku; když by do vody řeky nedosáhl – šikmo k břehu, počátek řeky
  u pramene –, dostane potok poslední bod na břehu řeky směrem k nejbližšímu místu její osy; dřív
  mezi potokem a řekou zůstávalo 2–10 m souše na většině map s pramenem a části map se dvěma
  řekami, test `stream-mouth.test.ts`) → výšky od nejnižšího políčka (i
  hladiny řek). Když trasa řeky či potoka nevede, vrátí terén suché mapy bez `rivers` – pokus
  neprojde (`skeleton-rivers`). **Generátor:** čtvrtý parametr `skeleton?: SkeletonSlice | null`
  u `generateAcceptedLandscape`, `generateLandscape`, `generateLandscapeAttempt`; prázdný výřez
  (`isEmptySlice` – bez řek, stezek i stran k horám) = null; verze `LayerVersions.skeleton?: 1`
  (`SKELETON_LAYER_VERSION`) jen s neprázdným výřezem –
  výřez bez verze, verze bez výřezu i typ prémie, který výřezu neodpovídá (`assertPremiumSlot` –
  Prémie na kostře níž), = `RangeError`. Krajina
  nese `skeleton` (výřez) a `rivers`; suchá mapa bit po bitu jako dřív. **Pásmo** (`band.ts`):
  mapa s řekou kostry projde celým pásmem; podíl lesa a úrodná políčka se měří bez
  `riverCorridorMask` (voda řek a souš do `RIVER_CORRIDOR_CELLS` = 8 políček od ní – úrodná
  počtem mimo masku, bez přepočtu), okolí vsi beze změny; „voda od okraje k okraji“ nahradí
  „potok souvisí s výtokem řeky“ a `skeleton-rivers` hlídá počet řek (hlavní tok + přítok za
  každý další vtok). Testy `skeleton/__tests__/terrain.test.ts`, `golden.test.ts` (zlaté otisky
  4 výřezů × 2 seedy) a pásmo `skeleton-band.ts` (300 seedů, ≥ 95 % do `MAX_ATTEMPTS`;
  `skeleton-band-river.test.ts`, `skeleton-band-junction.test.ts`). Měření:
  `measure-landscapes.ts 30 --skeleton straight|corner|junction|source|trail|ford`.
  **Stezka kostry na mapě** (Úloha 6; `skeleton/route.ts`, `features.ts`, `check.ts`, jen
  det-math): `skeletonRoute(l)` – od každého bodu stezky (`portTile`) nejlevnější cesta
  (`routeLeg`, cena `trailCellCost`) k jednomu bodu obejití vsi (`villageBypass`, 13 políček ≈ 195 m
  od vsi, zkouší se bokem ke směru od každého bodu stezky); ves ≥ 11 políček, voda řeky
  neprůchozí a souš do `SKELETON_ROUTE.bankCells` (1,5) od ní taky, plošina ostrožny prémie
  i s pásem 1 políčka (`spurPlateauMask` v `premium/route.ts`) taky, kromě
  **přechodu brodem**
  (`fordCrossings`: přímka kolmo na osu ve středu mělčiny – prostřední bod souvislého úseku
  `shallow` –, přes vodu a `bankCells + fordLandCells` za ni; průchozí jen políčka do
  `fordCorridorCells` 0,75 od ní) a prvních 4 políček od okraje; potok mapy se přebrodí
  s příplatkem 6 × (v místě přechodu je brod – Brod stezky, `withTrailFords`). Přechod se v úseku nahradí přesnou přímkou přes střed mělčiny a úsek se
  vyhladí (2 průchody) po kusech od středu brodu ke středu brodu – voda se přejde rovně, střed
  mělčiny leží na stezce. První bod se přisune na okraj mapy, každý úsek musí vést ≥ 150 m od
  vsi. `SkeletonRoute { legs, ends, fords }` – `fords` = středy mělčin (osa řeky ve světě),
  kterými trasa opravdu vede. Dva body = stezka kolem vsi, víc = křižovatka (`crossroads`, větve
  se potkají v bodě obejití), jeden = konec stezky (`trailEnd`). `skeletonFeaturesOf(l)`
  (`WeakMap`, počítá z `transferPrecision`) vrací `SkeletonFeatures`, null bez výřezu.
  `checkSkeleton(l)` → `'river' | 'route' | 'village' | null` (`check.ts`): každý bod řeky je
  u začátku či konce některé osy, trasa existuje a končí do 15 m od políček bodů stezky na
  okraji, řeka ani stezka nevedou do 120 m od vsi. `checkBand` ji volá až u pokusu, který jinak
  prošel (selhání `skeleton-<důvod>`). Testy `skeleton/__tests__/route.test.ts`,
  `skeleton-band-trail.test.ts` (stezka, křižovatka, konec, brod; 300 seedů).
- **Strany k horám a stěna hor** (plán 2026-12-09-mountain-border, Úloha 9; world-skeleton.md –
  Hranice po horách, Rozhodnutí plánu 8–9): výřez mapy uvnitř hranice nese
  `mountains?: MapSide[]` – strany (N, E, S, W), za kterými je horské políčko (`mountainSides`);
  chybí = žádné (výřezy uložené dřív, krajina bit po bitu jako dřív). Suchá mapa u hor má výřez
  `{ world: 1, rivers: [], trails: [], mountains }` (ne null) a verzi `skeleton: 1`; `isDry`
  a `seatSlot` dál jen podle řek a stezek (místo `dry`), roky novinek (`withSeatDiscoveries`)
  ani assety suché mapy (`requestedAssets` – dorovnání průměrné mapy `premium: 2`) se jí nemění.
  `skeletonKey` přidá `;m` + strany (řazené N, E, S, W) jen s neprázdnou položkou. **Zóny stěny**
  (`skeleton/mountain-wall.ts`, celočíselně): `mountainWallZones(slice, size)` → `Uint8Array`
  (size × size, řádek = y) – `WALL_BAND` (2) do hloubky `MOUNTAIN_WALL.bandCells` = 12 políček
  (180 m) od okraje strany k horám, `WALL_FOOTPRINT` (1) do `footprintCells` = 50 (stopa masivu –
  pásmo ji měřit nebude), jinak `WALL_NONE`; políčka do `gapCells` = 10 podél strany od bodu řeky
  nebo stezky na té straně jsou mezera (0); v rohu dvou stran větší zóna. Čísla v `MOUNTAIN_WALL`
  (`rules-map.ts`; výška a hloubka masivu jako u průsmyku a odstup vsi – pro terén stěny). Pás
  čte mřížka pochodu jako sráz (war.md – Pohyb vojska – Mřížka). Testy
  `skeleton/__tests__/mountain-wall.test.ts`, `war/__tests__/march-mountain-wall.test.ts`.
- **Stěna hor v terénu a pásmu** (plán 2026-12-09-mountain-border, Úloha 10; world-skeleton.md –
  Hranice po horách, Rozhodnutí plánu 9–10): `generateSkeletonTerrain` u výřezu s `mountains`
  předá terénu `TerrainOptions.mountainWall` (`MountainWallOptions` – strany jako `EdgeSide`
  přes `edgeSideOf`, zóny `mountainWallZones`, `villageEdgeCells`, přirážka `footprintCost`
  a `sculpt`); bez položky se volá jako dřív (bit po bitu). Suchá mapa: potok
  `mountainStreamRoute` (`terrain.ts`) – losy jako `routeStream`, protější strany mimo hory
  (vylosovaný směr, jinak druhý; v rohu kotliny od volné strany vylosovaného směru k druhé volné),
  pásem neprojde, ve stopě přirážka `MOUNTAIN_WALL.streamFootprintCost` (`wallStreamCost`); soutok
  potoků se nestaví. Mapa s řekou: start potoka (`planMapStream`) ne na straně k horám ani v pásu,
  napřed starty dál od hor než ves, stejná přirážka. Ves `clearOfMountains` (aspoň
  `villageEdgeCells` = 76 od stran k horám, u řeky i `villageAllowed`). **Masiv**
  `sculptMountainWalls(terén, výřez, náhoda, skipSide?)` (`mountain-wall.ts`, det-math, seed
  `mountain-wall`) až na hotový terén před posunem výšek o minimum (koryto potoka by ho jinak
  srovnalo – `carveStream` drží svahy údolí 0,9 m na políčko): profil `massProfile`
  (`premium/relief.ts`, sdílí i `waveNoise`, `smoothMin`, `footed`) – u okraje `edgeRiseM` 75–115 m
  nad terénem (vlna `waveCells`), hloubka `depthCellsPerM` × výška (nejvýš `footprintCells`),
  úpatí zvlní `warpCells`, drsnost `roughM`; v rohu vyšší z obou masivů. Údolí: v mezeře kolmo
  k okraji přes celou stopu (osa zvlněná, u okraje přesně u bodu) a kolem vody – dno ± `valleyFloorCells`
  (5 → 9) v úrovni okolí, stěny nejvýš `valleyWallSlope` 0,24 m/m (vyduté úpatí
  `valleyFootCells`); vodu, okolí vody a rovinu vsi nemění (`reliefKeep`). `skipSide` (strana
  průsmyku brány) masiv nestaví. **Pásmo** (`measureLandscape`): převýšení bez stopy (zóna ≥ 1),
  podíl lesa a úrodná políčka celé mapy, `usableShare` = podíl měřené mapy mimo stopu –
  `checkBand` jím násobí dolní mez úrodných políček (mapa bez hor 1, beze změny); voda od okraje
  k okraji na mapě u hor = mezi dvěma stranami, strana k horám jen mezerou ve stěně (zóna 0
  u okraje – potok z průlomu brány, výtok řeky; `spansOppositeEdges`). `checkSkeleton`
  vrátí `mountains`, když ves leží blíž než `villageEdgeCells` ke straně k horám (místo se
  nenašlo). Stezka krajiny (`skeletonRoute`) vede údolím mezery – v pásu do ± 5 políček od bodu.
  Testy `skeleton/__tests__/terrain.test.ts` (stěna, ves a potok, bez hor bit po bitu),
  `golden.test.ts` (`hory-strana`, `hory-roh`), pásmo `skeleton-band-mountains.test.ts`
  (`hory-strana`, `hory-roh`, `hory-řeka`).
- **Brána – průsmyk na straně hor** (plán 2026-12-09-mountain-border, Úloha 11; world-skeleton.md –
  Hranice po horách, Rozhodnutí plánu 11): `dryTerrain` (`skeleton/terrain.ts`) losuje průlom
  (`pass-entry` – stejný los) z `passEntryCandidates(slice, size, cornerGap)` – body
  `mountainPassEntries` (`passEntryTrails` na stranách z `mountains`); když žádný není, ze všech
  jako dřív (mezera ve stěně u stezky k horám zůstane). `passFits(slice, size, cornerGap)` – průlom
  se vejde: bod pro něj je a žádný z losovaných neleží naproti horám (ves 76 políček od průlomu
  i od hor se na 128 nevejde) ani ve stopě stěny sousední strany k horám (roh kotliny – potok
  z průlomu pramení pod masivem a okraje se v mezeře nedotkne, pásmo `water-edges`); brána, kde
  ne, průsmyk nenabízí (`worldSeatSlot`). Strana zvoleného bodu jde do `mountainWall(seed, slice,
passSide)` → `sculptMountainWalls(…, skipSide)`: stěnu tam nahradí masivy průsmyku
  (`sculptPass`), zóny stěny platí dál. `passStreamRoute` (`terrain.ts`) s `mountainWall`: pásem
  neprojde, ve stopě přirážka (`wallStreamCost`), končí na protější straně mimo pás – je-li
  protější strana k horám, na bočních stranách mimo hory (`passStreamGoals`). `skeletonPassPlan`
  dá do plánu `walls` (strany stěny mimo průlom) a předhůří průsmyku (`foothillAt`) končí
  k jejich stopě oblým svahem (`wallFootDistance` – `MOUNTAIN_WALL.footprintCells`), na masiv
  stěny v rohu kotliny se nevrší. Výřez bez `mountains` bit po bitu jako dřív. **Bod stezky
  brány k horám** leží aspoň `SKELETON.port.gateMargin` (= `cornerGapCells`) od rohu, v rohu
  kotliny aspoň `MOUNTAIN_WALL.footprintCells` od rohu se sousední stranou k horám
  (`gatePortRange` – docs/code/world.md, Tříděná síť stezek; plán 2026-12-09-mountain-border,
  otázka 3 – návrh Clauda, technika) – dřív u rohu průlom padl naproti horám a v rohu kotliny
  do stopy stěny (do 45 políček od rohu na 20 branách – měřeno před doladěním kostry) a průsmyk
  nevznikl (`BandFailureError`). Brány 5 seedů světa (1, 2, 3, 500 001, 20 270 101; kostra
  po doladění): ze 155 bran **137 s průsmykem na straně hor**, 12 posunutých z brodu dovnitř bez
  hor, 1 posunutá dovnitř bez bodu pro průlom (obě stezky u rohů – seed 1 (−88, −6); průsmyk
  nenabízí) a 5 bez místa sídla (brána zůstala na mapě s řekou 1, na křižovatce 3, na konci
  stezky 1 – `seatSlot` není stezka, jako dřív). Průsmyk se vygeneroval na všech 149 branách,
  které ho nabízejí. Testy `skeleton/__tests__/terrain.test.ts` (průsmyk brány u hor),
  `premium/__tests__/skeleton-trail-types.test.ts` (výřezy `brána-hory`, `brána-roh`),
  `premium/__tests__/skeleton-gate-corner.test.ts` (brány seedů 1 a 2 u rohu a v rohu kotliny),
  `world/skeleton/__tests__/gate-port.test.ts`, `golden.test.ts` (`brána-hory` bez
  prémie i s průsmykem), pásmo `premium/__tests__/skeleton-gate-band.test.ts`.
- **Uložený výřez a krajina políčka** (Úloha 9 plánu kostry; world-skeleton.md – Uložení):
  sídlo nese výřez (`Settlement.skeleton`, sloupec `settlement.skeleton` jsonb, migrace
  `0041_settlement_skeleton`; chybí nebo null = suchá mapa) a krajina se generuje z něj, ne
  z políčka – `settlementLandscape` předá výřez jako čtvrtý vstup
  (`LandscapeSource.landscapeOf(seed, verze, typ, výřez)`). Klíč mezipaměti krajin serveru
  (`landscape-cache.ts`) má u mapy z kostry navíc verzi `skeleton` a `skeletonKey(výřez)` –
  sousedé se stejným seedem a verzemi, ale jiným výřezem, dostanou každý svou krajinu; suchá
  mapa má klíč jako dřív. Sídlo bez výřezu (vývojové, z doby před kostrou) na políčku, kudy
  kostra vede, má krajinu bit po bitu jako dřív. **Prázdné políčko** (pochod vojska –
  `emptyCellLandscape(worldSeed, cell, versions?, cache?)`, `cell-landscape.ts`) bere výřez
  z kostry světa (`skeletonSlice`) a verze `cellSkeletonVersions(slice, versions?)` (s kostrou
  i se stranou k horám `skeleton: 1`, prázdný výřez bez ní – tytéž verze beze změny); mapa
  z kostry, která pásmem neprojde ani ve 4 oknech po `MAX_ATTEMPTS` seedech, má první pokus bez
  pásma (pochod krajinu potřebuje vždy). `createCampaignCells` drží mezipaměť kostry pro seed světa.
  `settledCellLandscape(seed, verze, typ?, výřez?)`. **Ves syna** (a nová ves hráče při odchodu) je na
  suché mapě bez výřezu, nebo na stezce bez řeky či suché mapě u hor: sídlo dostane výřez
  políčka, verze `cellSkeletonVersions` a seed `emptyCellLandscape`, takže jeho krajina i překážky
  jsou bit po bitu tytéž jako na prázdném políčku (test `new-village.test.ts`) – world.md – Ves syna na suché mapě
  nebo na stezce.
- **Prémie na kostře** (`premium: 2`, Úloha 10 plánu kostry; world-skeleton.md – Mapa z kostry):
  průchod 2 bere řeku a stezku z výřezu, vlastní nepřidává. `SKELETON_PREMIUM_SLOTS`
  (`premium/types.ts`) – seznam míst typu: soutok `river`, niva a Skalní meandr `ford` i `river`
  (od 2. 12. 2026 – na řece bez stezky brod jen pro vesničany: `trailRoute` ve `water.ts`
  vrátí undefined, prvek `route` chybí a kontrola typu chce jen brod řeky), horský průsmyk
  `trail` (`seatSlot` výřezu z `world/skeleton/sites.ts`); ostatní typy jen na
  suché mapě s průchodem stejným jako 1. `assertPremiumSlot(type, version, slice)` (volá ho
  generátor hned na začátku): průchod 1 jen bez výřezu, průchod 2 jen typ na svých místech, jinak
  `RangeError`. `premiumPassOf(type, version)` – typy kostry ve verzi 2 z `SKELETON_PREMIUM_PASSES`
  (`SKELETON_WATER_PASSES` – soutok, brod; `SKELETON_MOUNTAIN_PASS_PASSES` – průsmyk),
  `hasPremiumPass(type, version = 1)`. `premiumFeaturesOf` verzi bere z krajiny:
  s výřezem 2, bez něj 1 (verze 1 výřez nemá, ostatní typy mají v obou verzích stejný průchod).
  `PremiumPassContext.skeleton` (výřez nebo null); `PremiumPass.skeletonTerrainOptions` – terén
  mapy z kostry se generuje znovu ze seedu terénu pokusu a výřezu s nimi (`passTerrain` →
  `generateSkeletonTerrain(…, options)`). Prvky řeka a brody hlavního toku
  (`riverSites(l, l.rivers[0])`). Typ „splavná řeka“ je zrušený (Martin 29. 11. 2026: „Odteď bude každá řeka splavná“) –
  plavba je vlastnost každé řeky kostry (boats.md). **Soutok:**
  (premium-landscapes.md – Soutok dvou toků, Martin 1. 12. 2026) – terén mapy z kostry s volbou
  `tributary` (`SkeletonTerrainOptions`, `widenTributary` v `skeleton/terrain.ts`): potok mapy je
  přítok – šířky násobí jedno číslo, aby medián v posledních `TRIBUTARY_MOUTH` bodech byl aspoň
  `SKELETON_CONFLUENCE.tributaryShare` (0,6) šířky řeky u ústí. `addSkeletonConfluence`
  (`premium/confluence.ts`): vrchovina `heightM` + `uplandAboveM` nad hladinou řeky v soutoku,
  řeka i přítok (`flowWaterOf` – voda toků bez tůněk) v údolích – dno od okraje vody u soutoku
  `plainCells` (10–17 políček), proti proudu `narrowCells` (3–6), přechod `plainRadiusCells`
  (24–46 od ústí); svah esovka (smoothstep) s nejprudším místem `wallFallM` 3 m na políčko (do 2. 12. 2026 3,5). Dno
  u soutoku klesne k hladině toků + `plainAboveM` (niva – hladina řeky a přítoku vážená 1 / (1 + d²)
  podle vzdálenosti k nejbližšímu bodu každého toku, `nearestLevel`; hladina jen nejbližšího bodu
  dávala schod ≈ 10 m, kde se nejbližší tok mění) i s patou svahu
  (`plainFootCells` – plně do 2 políček před okrajem dna, plynule do 20 za ním). Rovina vsi
  zůstane dole – do `villageFloorCells` (20) od vsi bez zdvihu. Ostrožna jen v klínu mezi řekou
  a přítokem (Martin 1. 12. 2026 – protější břeh neplatí): `wedgeCandidates` – políčka klínu
  (`landRegion` toků z osy klínu mezi směry proti proudu přítoku a řeky, když se nevejde, po
  proudu řeky) do `CONFLUENCE.maxCells` od soutoku, nejbližší první, osa od soutoku;
  `spotAmong` – natočení `turnDeg`, napřed místa s vrchovinou za šíjí (`backCells`,
  `backRoomCells`, hřbet mimo rovinu vsi), `spurFit`. Plošina od vody `SPUR.bankGap` + výška /
  `flankFallM` (3,5 – bok k vodě zalesněný); když se nevejde, plošina o `lowerStepM` (10 m) nižší,
  nejníž `CONFLUENCE.heightM[0]`. Plošina různě velká (Martin 1. 12. 2026): plocha ze seedu
  rovnoměrně v `SKELETON_CONFLUENCE.plateauHa` (1–12 ha), poloosy `plateauSize` (elipsa v poměru
  stran `SPUR`) jdou do `wedgeCandidates`, `spotAmong`, `spurFit`, `sculptMassif` i `addSkeletonSpur`;
  když se nevejde ani nejníž, plocha × `plateauShrink` (0,75, nejméně 1 ha). Plocha podle losu je
  v `Promontory.targetHa`. Kontrola typu (`skeletonConfluence.sites` ve `water.ts`): `plateauFits`
  – změřená plošina aspoň `plateauMinShare` (0,8) z `targetHa` (místo `SPUR.minPlateauHa`) –
  a `cartRouteToPlateau`: Dijkstra od `villageSite` do obrysu plošiny po krocích `CART_STEPS` (na
  políčko vzdálené dvě políčka, 16 směrů), každý krok jako osa v `axisCartCheck` – výšky
  bilineárně v bodech mřížky pěšin (`cartGridPerCell` 4 na políčko), kusy dvou buněk se sklonem
  nejvýš `cartMaxGrade` (0,1), voda přes `watersCenterline` – v korytě jen mělčina aspoň
  `cartFordShallow` (0,55), vodní políčko mimo koryto neprůchodné. Čísla = `CART_ROUTES.maxGrade`,
  `PATH_GRID_PER_TILE` a `PATH_FORD_SHALLOW` (`village/paths/terrain.ts`) – shodu hlídá test.
  Kontrola běží nad `transferPrecision` krajinou (`premiumFeaturesOf`). Tvar jako Skalní meandr – `sculptMassif`, `ridgeOut`, `throatCap`, `coreKeep`
  (exportované z `meander-spur.ts`, čísla `MEANDER_SPUR.massif`): jádro klínu kolem ostrožny bez
  zdvihu údolí, hrdlo za šíjí nejvýš po hřbet. Bez schodu (kolo 4, 1. 12. 2026 – seed 58: schod
  30–45 m na jediném políčku v lese u okraje mapy): `MassifPlan.frontCos`
  (`SKELETON_CONFLUENCE.frontCos` −0,5 až 0,8 – kosinus úhlu od osy šíje kolem středu plošiny)
  – bok čela (mez převýšení / `forestFallM`) a bok strany šíje (až k vodě) se v `sculptMassif`
  smíchají po úhlu (zdvih, ne délka svahu), Skalní meandr dál přechází v pásu `rockFrontShare`
  podél osy (strana šíje je tam jádro smyčky u vody; dalekou stranu šíje přes celý klín pás
  rozřízl přímkou kolmo na osu); `MassifPlan.coreFadeCells` / `coreKeep(…, fade)` – jádro klínu
  přejde do zdvihu údolí do stran přes `wallSpan` (1,5 × hloubka / `wallFallM`), ne přes 10
  políček `coreFadeCells` (prstenec ≈ 10 m na políčko při zdvihu 60–80 m). Hlídá test
  `skeleton-river-types` (`landStep` – největší skok mezi sousedy souše mimo pásy skalních stěn
  a pás čela masivu 1,5 × výška / `maxFallM` + 3 políčka od obrysu plošiny nejvýš 9 m; rovně
  a ohyb 1–6, rovně 52 a 58). Úrodnost (`Terrain.tilt`) vidí vrchovinu i svahy
  údolí jako stoupnutí celé krajiny, plošinu na výšce před masivem (pole nahoře), boky masivu
  jako svah; `fertilityAverageMean`. Stěny masivu jako u meandru (`isMassif` v `cliff-walls.ts` –
  soutok jen na mapě z kostry). Průchod 1 (mapa bez kostry, `addConfluence` – `finishRiver`) má
  dál `raiseUpland` (`CONFLUENCE.upland`) a ostrožnu `sculptSpur` se souvislým čelem.
  Strže (`gullies.ts`) vznikají před průchodem typu – plošinu
  ostrožna srovná, jinak se jen zvednou s krajinou. **Ostrožna `SPUR`** (Martin 28. 11. 2026 – plošina pro hradiště): rovná
  plošina – elipsa `halfLength` 9,5 × `halfWidth` 7,5 políčka (≈ 285 × 225 m, ≈ 5 ha; `sculptSpur`
  ji srovná, i sníží vyšší terén – `onPlateau`), svahy `fallM` 3,5 m na políčko, za ní šíje
  s předhradím do vnitrozemí (`neckHalfWidth` 2,5 – 75 m široká, `neckLength` 8 políček se spádem
  `neckFallM` 0,25 m na políčko, pak hřbet `ridgeFallM` 1,2; jen zvedá – vyšší vnitrozemí zůstane).
  `spurFit` (body okraje plošiny a předhradí – `spurProbes`): plošina na souši ≥ `mapMargin` od
  okraje, předhradí na souši, mimo jiné ostrožny; `'full'` = celá za rovinou vsi (27 políček),
  `'partial'` = plošina ≥ `SPUR.villageCells` 20 a předhradí ≥ `neckVillageCells` 22 (místo `full`
  má přednost). `describeSpur` – obrys plošiny 32 paprsky (místa do `plateauDropM` 1 m od výšky
  plochy, k šíji jen po konec elipsy); kontrola typu (`promontorySite` v `relief.ts`, i pro průsmyk) –
  `areaHa` ≥ `SPUR.minPlateauHa` 4, jinak pokus neprojde. Prvky řeka,
  brody, `confluence` (konec potoka) a ostrožna. **Říční niva**
  (Martin 30. 11. 2026, vzor Libice a Mikulčice; typ jen na kostře – průchod 1 nemá,
  `assertPremiumSlot` ho ve verzi 1 odmítne RangeError): místo `ford` (jako Skalní meandr; dřívější
  vyvýšenina nad brodem zanikla 2. 12. 2026), `skeletonTerrainOptions: { singleFord: true, floodplain: true }`. `carveRiverCourses` s
  `meanderBelt` dá hlavnímu toku bez přítoků pás meandrů (`skeleton/meanders.ts` – `meanderBelt`,
  čísla `FLOODPLAIN_MEANDERS`): mezi rovnými úseky u bodů okraje (`portLeadCells`) osa se
  sinusovým směrem θ = A · cos φ – náběh, smyčka (118–124°, 48–54 políček osy), malý ohyb
  (50–60°, 18–22), velký (100–108°, 62–68), malý, stejná smyčka, doběh; celý pás leží na jedné
  straně přímky mezi rovnými úseky (druhá zůstane vsi). Strana, posun podél přímky a měřítko
  (`minScale` 0,9) se zkouší, dokud osa nemá `roomCells` od okraje; jinak obvyklé meandry.
  Krajní smyčky podle `loopFates` (ostrov `islandShare` ⅓ – druhá smyčka slepé rameno; jinak
  `twoOxbowsShare` ½ dvě slepá ramena, jinak jedno): `loopNeck` najde hrdlo (nejbližší body
  ramen smyčky), `cutThrough` je průraz hrdlem (Hermitova křivka se směry toku) v ose hlavního
  toku, smyčka je slepé rameno `MeanderBelt.arms` od ucpaného horního konce (`oxbowPlugCells` 5
  od osy řeky) k dolnímu konci hrdla. Ostrov: místo krajní smyčky mírný ohyb
  (`islandBendTurnDeg`, `islandBendLengthCells`; konec pásu na přímku srovná `localBelt`),
  `canoeIsland` uprostřed mírného úseku (od rovného úseku u bodu okraje po konec mírného ohybu,
  `islandMarginCells`) odkloní osu hlavního toku na jednu stranu a užší rameno na druhou o šířku
  souše (`islandWidthCells`, podél ostrova × (1 − |2u − 1|³) – kanoe se špičkami) + polovinu
  šířky vody ramene, plynule u konců (`islandTipShare`); délka `islandLengthRatio` × šířka.
  Ramena kolem ostrova musí mít `roomCells` (`withStraights` jinak null – další umístění pásu).
  `carveArm` (`skeleton/rivers.ts`): osa bez meandrů, šířka `oxbowWidthShare` 0,7 /
  `islandArmWidthShare` 0,6 šířky řeky (slepé rameno se k hornímu konci zúží na polovinu), dno
  pevné (`fixedBed`) – slepé rameno hladina řeky v ústí, rameno kolem ostrova od rozdvojení
  k soutoku a uprostřed brod (`placeFords`); ramena jsou v `Landscape.rivers` za hlavním tokem
  a `Landscape.riverArms` (`RiverArm` – index a druh `oxbow` / `island`) je označí: pásmo je
  nepočítá mezi toky kostry (`skeletonRiversOk`), `riverCenterlines` dá slepému rameni tok
  `OXBOW_COURSE` (stojatá voda jako tůň – rákosí, led), přenos do prohlížeče `riverArms` nese.
  Brod mimo smyčky, velký ohyb a ostrov i s průrazy (`bigBends`, `BELT_FORD_GAP_CELLS`), niva širší
  (`floodplainCells` 6 místo 2). Body okraje ani graf kostry se nemění; bez volby `floodplain` je
  koryto bit po bitu jako dřív (náhoda se nečerpá). `addFloodplainTerrace`
  (`premium/river-floodplain.ts`, čísla `FLOODPLAIN_TERRACE`): jen mapa s rameny pásu
  (`riverArms` – pás se vešel); jádra meandrů (`meanderCores` – políčko ≥ 9 od vody, z 16 paprsků
  do 26 políček aspoň 10 narazí na vodu, šíje míří kam ne), nejhlubší první, šíje natočená 0, ±20,
  ±40°; `spurFit`, potok ≥ `SPUR.otherWaterCells` od plošiny a `aboveFloods` – zkusmo
  vytvarovaná plošina, každé políčko uvnitř obrysu (`describeSpur`) aspoň `floodClearM` 4 m nad
  dnem nejbližší vody (`heightAboveStream` – tisíciletá voda 3,5 m). Ostrov: `addFloodplainIsland`
  (čísla `FLOODPLAIN_ISLAND`) na největší souši obklopené vodou (`islandCells` – 4-sousedství,
  nedosažitelná od okraje) zvedne písečný přesyp – `heightM` 4,5–5,5 m nad hladinou ramen
  (`islandWaterLevel`), od břehu (`bankGap` 0,5) `faceFallM` 4 m na políčko – špičky zůstanou
  nízké; `floodplainIsland` změří plochu
  a jádro (≥ `coreAboveM` 4 m nad hladinou). Ostrožna
  `SPUR` druhu `floodplain-terrace`, výška `heightM` 4,5–6 m nad hladinou řeky u terasy, svah
  `faceFallM` 2 m na políčko (mírný), šíje `ridgeFallM` 1. Úrodnost: celá souš na černozemi
  (`chernozemEverywhere` – +15, Kalibrace – Černozem; dřív jen terasy nad nivou);
  `fertilityAverageMean`. Prvky řeka a brod, terasa (`promontory`), `confluence` (ústí potoka do
  řeky – do poloviny šířky + 2 políček od osy), `route` (stezka kostry, aspoň jeden brod) a na
  mapě s ostrovem `island` (obrys souše – `cellsOutline`) a `ford` na rameni kolem ostrova
  (`floodplainIslandSites` – ostrov `areaHa` 3–6 ha a jádro ≥ `minCoreHa` 2 ha, jinak pokus
  neprojde). Les =
  lužní les a doubravy – patří k nivě, ne asset (Martin 2. 12. 2026: „lužní les vynech - ten je
  jenom na nivě“): vrstva překážek se ptá `hasOakForest` –
  `forestScatter().floodplain`; 3D stromy okraje `floodplainLook` (`obstacles/species.ts`) podle
  `bankDistance` nejbližšího toku (`ctx.stream`, hledá do `FLOODPLAIN_BELT_TO_M` 90 m): u vody
  topol 45 %, jilm 40 %, dub 15 %, od 40 do 90 m plynule k doubravě (dub 90 %, jilm 10 %);
  impostory vnitřku `floodplainImpostorLook` jen dub (atlas jilm a topol nemá – nový render až na
  pokyn); mladé stromky `FLOODPLAIN_YOUNG_SPECIES` (`woodland.ts` – dub, jilm, topol). Hashe
  rozmisťovačů se čerpají stejně, krajina mimo nivu je bit po bitu stejná; otisk vrstvy nivy
  (výřez brod, seed 1) v `obstacles.test.ts`. Vrby, olše a jasan modely nemají. **Skalní ostrožna
  v meandru řeky** (Martin 30. 11. 2026, vzor Český Krumlov, Loket, Rožmberk; typ `meander-spur`
  jen na kostře jako niva): místo `ford`, `skeletonTerrainOptions: { singleFord: true, incised:
true }`. `carveRiverCourses` s `incised` dá hlavnímu toku bez přítoků zaklesnuté meandry
  (`skeleton/meanders.ts` – `incisedBelt`, čísla `INCISED_MEANDERS`) bez slepých ramen a ostrova,
  dno `floodplainCells` 1, ve dvou podobách – los `loketShare` napůl (`MeanderBelt.form` →
  `Terrain.incisedForm`, `MeanderSpurForm`): Loket tři ohyby (malý, velká smyčka
  `loketLoopTurnDeg`, malý), Krumlov pět (malý, velký `bigTurnDeg`, malý, velký, malý);
  `withStraights` dostane, které ohyby jsou velké (`isBig`). Brod jen `fordGapCells` 3–16 políček
  podél toku od ohybu s ostrožnou (`MeanderBelt.spurBend` – u Krumlova jeden z velkých ze seedu),
  mimo velké ohyby. Potok mapy ústí u brodu (`mouthNearFord`
  v `skeleton/terrain.ts` – do `mouthCells` 14 od brodu, ne do jádra smyčky: nejvýš `mouthRayHits`
  8 z 16 paprsků do `mouthRayCells` narazí na řeku). `addMeanderSpur` (`premium/meander-spur.ts`,
  čísla `MEANDER_SPUR`; bez podoby – pás se nevešel – terén beze změny): ostrožna v jádru smyčky
  nejblíž brodu (`spurSpot` – `meanderCores` z nivy, `spurFit` – místo `'full'` má přednost, potok
  a tůňky mimo plošinu; Loket větší plošina `loket` – `SpurPlan.halfLength` / `halfWidth`,
  `SpurSize` v `river.ts`, zkusí i menší o `shrink`), u Krumlova rovina města (`townSpot` – z jader
  mimo ostrožnu a šíji souš do `town.radiusCells` od jádra, `waterGapCells` od vody, daleko od vsi,
  bez tůněk; první s `targetHa`, jinak největší aspoň `minHa`), pak údolí zaříznuté do vrchoviny
  hloubky `valleyDepthM` 40–80 m (Martin 2. 12. 2026 – česká údolí, ne kaňony): `valleyReach` –
  dosah svahu, nejmenší přes body osy řeky z „(vzdálenost od okraje vody − dno) × nejprudší místo
  svahu“, a `valleyRise` – esovka (smoothstep) do libovolné výšky, dlouhá 1,5 × převýšení /
  nejprudší (pořadí bodů se s výškou nemění, nižší svah je jen kratší); svah podle zakřivení
  (`banksAlong` – nejprudší místo `straight` 3,3 m na políčko, `outer` 4,2, `inner` 2 s dnem
  4 políčka, u brodu `fordCells` plynule k vnitřní; skalní výchozy `outerRock` – na vnější straně
  vlna podél osy s délkou `periodCells`, fáze ze seedu, nad `wave` až 8 m na políčko; do 2. 12.
  2026 přímá stěna 9 / 14 / 5 m na políčko);
  rovina potoka (`plain` – Martin 30. 11. 2026, bez vodopádů: do `floorCells` od osy potoka
  původní výška, dál `wallFallM` 3,3 m na políčko k vrchovině; na straně ostrožny vrchovinu drží
  osa ostrožny se šíjí do `guardCells`, potok tam má úzké dno `narrowCells`); jádro smyčky
  s ostrožnou zůstane dole až za šíji (poloosa plošiny + `SPUR.neckLength` + `neckBlendCells`,
  do stran `coreFadeCells` – `coreKeep`); hrdlo za šíjí nejvýš po strop `throatCap` (rampa
  hřebene `ridgeAt` do poloviny šířky jádra od osy, dál do stran a zpět k plošině `forestFallM`),
  úrodnost snížení nevidí (hřbítek ze zdvihu bez stropu); rovina vsi zůstane na stoupnutí u vsi
  do `RIVER.villageKeep[0]`, dál se k okolí zvedne (i sníží) nejvýš `plain.wallFallM` na políčko
  (zátoka bez prstence srázu) a svah údolí řeky tam sahá jen do výšky roviny (`valleyRise` –
  kratší, rovina vsi rovná až k hraně); rovina města (Krumlov) na výšce `town.heightM`
  nad řekou, okolí nejvýš rovina + `wallFallM` 3,5 na políčko (i snížení), úrodnost ji vidí jako rovinu.
  Potok i tůňky stoupnou s terénem (hladina po proudu nikdy nestoupá, od ústí proti proudu nejvýš
  `streamDropM` na políčko – bez vodopádu u ústí), stoupnutí jde do `Terrain.tilt` jako u soutoku – strmá stěna údolí řeky jako hřbítek (podíl podle průměru svahu – `massif.gentleFallM`, mírný svah údolí úrodnost nevidí), svah
  od roviny potoka k vrchovině celý (náběh jako u průsmyku).
  Ostrožna `SPUR` druhu `meander-spur` (`addSkeletonSpur` se `SpurPlan.sculpted` – `sculptSpur`
  terén nemění), `heightM` 30–50 m nad řekou (aspoň `belowUplandM` pod vrchovinou). Tvar dá
  `sculptMassif` (`MEANDER_SPUR.massif`, Martin 1. 12. 2026 – skála jako v Čechách, šíje bez
  srázu): plošina – elipsa s poloměrem ± `outlineShare` (vlny `outlineWaves`, fáze ze seedu,
  `detAtan2`), aspoň `waterGapCells` od vody, srovnaná na výšku plochy; hřbet šíje (do `reach`,
  šířka `SPUR.neckHalfWidth`) po profilu `ridgeAt` – sedlo `saddleM` (sin² od nejdelšího
  poloměru obrysu), za šíjí rampa `ridgeFallM` s náběhem `ridgeEaseCells` (Martin 1. 12. 2026 –
  před šíjí bez stěny); masiv počítá z krajiny bez zdvihu údolí (předaný `lift`) a k zdvihu
  přičte jen díl `keep`, takže hřeben v přechodu k šíji nepoklesne; boky hřebene
  (`distanceToMask` k hřebeni a k vodě) smoothstepem k vodě, před šíjí nejvýš přes převýšení /
  `forestFallM`, na skalních úsecích (vlna `rockWaves` nad `rockWave`, mimo šíji do
  `rockFrontShare`, jen kde pata skalního úseku leží do `rockWaterCells` od vody – ne skalní
  stěna z louky) kratší o `rockShare`, nejstrměji `maxFallM`; jádro smyčky jen zvedne
  (`coreKeep` – kde zůstalo bez zdvihu údolí), rovinu vsi ne; mírný svah k šíji (`gentleFallM`)
  do `Terrain.tilt`. Za šíjí `ridgeOut`: dokud v pásu `ridgeProbeCells` od osy krajina sahá
  aspoň `ridgeProbeM` pod rampu, zvedne osu na rampu (nejvýš o `ridgeProbeM`, boky přes převýšení
  / `ridgeSideFallM`, k vodě do `bankCells`), za koncem rampy hřbet klesá `forestFallM` (šíje bez
  rampy až k dnu, jinak nejvýš o `ridgeProbeM`); zvednutí do `Terrain.tilt`. Skalní stěny masivu `cliffWallsOf` (`massifWalls` výš), stěny údolí řeky
  mapy se skalním meandrem jen na strmém pásu (`valleyWalls` – `steep: CLIFF_WALLS.tall`, 2. 12.
  2026 – mírný pás nad řekou po celém údolí by dal řadu desek); popis nese
  podobu `Promontory.form` a u Krumlova `Promontory.town` (`TownPlain` – obrys z 32 paprsků po
  rovných místech, plocha rovných políček, výška – `describeTown`). Prvky (`water.ts` –
  `skeletonMeanderSpur`, `meanderSpurForm`): řeka a brod, ostrožna (`promontory`), `confluence`
  (ústí potoka), `route` a u Krumlova `town-plain` s obrysem – jen když stezka kostry vede brodem
  (`singleFordPoint`), brod i ústí leží do `fordMaxM` / `mouthMaxM` od středu ostrožny (Loket
  `loket.fordMaxM` / `mouthMaxM`), plošina Lokte má aspoň `loket.minPlateauHa` a rovina Krumlova
  aspoň `town.minHa`. `fertilityAverageMean`. Test
  `skeleton-river-types.test.ts` (tvar, vůz po hřebeni `axisCartCheck` a hrdlo bez stěny –
  `spurRidge`, zlatý otisk `meander-spur@brod1`), pásmo
  `skeleton-meander-spur-band.test.ts`. **Horský průsmyk**
  (Úloha 11; průlom s potokem 29. 11. 2026): terén typu `skeletonTerrainOptions.passStream`
  (`generateSkeletonTerrain` → `dryTerrain`): průlom u bodu stezky, který je na své straně mapy
  sám a aspoň `cornerGapCells` od rohu (`skeleton/pass-entry.ts` – `passEntryTrails`, los ze
  seedu terénu; brána u hor jen na straně k horám – `mountainPassEntries`), pramen `trailGapCells` od bodu stezky ke středu strany (`passStreamStart`),
  dál jako průchod 1 (`PassStreamOptions` se `start`). `skeletonPassPlan(input, slice)` najde bod
  stezky podle pramene (`trailEdgePoint`), ostatní body stezky jsou `ports` (masiv kolem nich
  ustoupí údolím); null = výřez s řekou, pramen jinde nebo ves u okraje (pokus neprojde). Terén
  `sculptPass` jako průchod 1 (`fertilityAverageMean`). Prvky `skeletonMountainPassSites`: průlom
  (`passSite`, sdílené s průchodem 1), `route` = stezka kostry, která musí vést do
  `MOUNTAIN_PASS.routeBreachCells` od průlomu, a ostrožna v ústí (`addPassHill` jako průchod 1,
  stezka kostry plošinu obchází – `spurPlateauMask`; napoprvé 45 % ze 40 seedů výřezu E–W, průměr
  2,3 pokusu, úrodná políčka medián −15,8 % – dřív bez předhůří a sedla 60 %, 1,77, −14,3 %). Krajina nese `skeleton`, `rivers` a `premium`, `river` nemá. `enterGame`
  ukládá do Úlohy 13 dál průchod 1 (sídlo zatím bez výřezu). Testy
  `premium/__tests__/skeleton-river-types.test.ts` (ostrožna, u soutoku plošina různé velikosti
  a cesta vozem od vsi na plošinu – i `axisCartCheck` po ní, zlatý otisk
  průchodu 1 – `PREMIUM1_GOLDEN` všech typů, `RangeError`), `skeleton-trail-types.test.ts`
  (jediný brod na trase, ostrožna ≥ 15 m nad brodem, průlom u bodu stezky a do `routeBreachCells` od trasy, masivy ≥ 60 m, okraj nejvyšší – `expectBreach`,
  konce trasy v bodech výřezu – stezka E–W i N–S) a pásmo `skeleton-type-band.ts`
  (`skeleton-river-band.test.ts` – soutok × výřez rovně a ohyb, 300 seedů: projde 300/300,
  napoprvé soutok 47 / 65 %, mapa bez prémie 64 / 81 %;
  `skeleton-trail-band.test.ts` – brod na výřezu brod, průsmyk na výřezu stezka: napoprvé brod
  61 % (mapa bez prémie 64 %), průsmyk 55 % (94 %) – průsmyk nejčastěji neprojde, když potok
  ústí na stranu pohoří nebo je ves blízko; po předělání tvaru 29. 11. 2026 napoprvé 34 % ze
  100 seedů (stejným měřením dřív 51 %; plán 51 %, dřív 55 %), průchod 1 napoprvé 39 % (dřív 62 %,
  plán 60 %, dřív 68 %) – hřbet uvnitř mapy častěji narazí na potok, pohoří ubere úrodná políčka
  a vrch u krátkého hřbetu nedosáhne 60 m; s masivem za okrajem mapy napoprvé 31 %, průchod 1
  39 %, průměrně 3,2 / 2,4 pokusu; s průlomem a potokem z něj (29. 11. 2026) napoprvé 50 %,
  průchod 1 56 %, průměrně 2,3 / 1,7 pokusu, ze 100 seedů žádný nevyčerpá pokusy – neprojde
  nejčastěji úrodnost, masivy podél celého okraje uberou úrodná políčka; pásmo projde). Měření:
  `measure-landscapes.ts 200 confluence --skeleton straight`. Závěrečné měření všech výřezů
  (300 seedů, 8. 11. 2026) je v `docs/design/world-skeleton.md` – Výsledky měření generátoru.
