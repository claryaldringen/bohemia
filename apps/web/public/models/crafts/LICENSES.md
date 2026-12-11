# Licence modelů řemeslných staveb

Přístřešky nadzemních dílen (`pristresek-*.glb`) a zemnice u milíře (`milir-zemnice.glb`) vznikly stejným skriptem
(`crafts.py`, Blender z příkazové řádky, atlas z `craft_atlas.py`); platí pro ně totéž co pro ostatní soubory
níže. Hrnčíř, kovář, tesař, uhlíř a milíř jsou vymodelované procedurálně skriptem Blenderu
`tools/blender/crafts.py` – hrnčíř, kovář a tesař jsou polozemnice, uhlíř zemnice z
`tools/blender/dwellings.py` (postup v hlavičce `crafts.py`). Atlas textur sestavuje
`tools/blender/craft_atlas.py`: je to atlas obydlí (`tools/blender/atlas.py`, licence a výřezy
v `../dwellings/LICENSES.md`) rozšířený o pásy a oblasti řemesel. Textury, ze kterých vychází,
pocházejí ze hry **0 A.D.** – autor **Wildfire Games** (https://www.wildfiregames.com/), licence
[Creative Commons Attribution-ShareAlike 3.0](http://creativecommons.org/licenses/by-sa/3.0/).

Úpravy nad atlasem obydlí: **mech** (střecha uhlíře, `atlas-moss`) z `grass_04.png` a
`forestfloor_003.png` přebarvený do mechových polštářů po řadách došků; **zem milíře** z `mud_01.png`
ztmavená sazemi a popelem s drny z `grass_04.png`; **hliněná kopule pece** z `mud_01.png` přebarvená
do vypálené hlíny se sazemi; **kameny** z `shoreline_stoney_a.png` zvětšené na lomový kámen (soubory
terénu viz `apps/web/public/textures/terrain/LICENSE.md`, v repu jako `grass-lush.jpg`, `forest-floor.jpg`,
`mud.jpg`, `gravel.jpg`). Uhlí, žhavé uhlíky, železo, keramika, kůže a voda jsou procedurální
(šum, bez cizích souborů). **Žádný výřez nezasahuje do loga Wildfire Games** (`celt_struct.dds`
345–512 × 130–210 px) – používají se jen výřezy atlasu obydlí. Upravené soubory jsou šířeny pod
stejnou licencí CC BY-SA 3.0. Licence se týká jen těchto souborů, ne zbytku hry Bohemia.

| Soubor                   | Původní soubory (art/…)                                                                                                                                                                                                   |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `hrncir.glb`             | atlas obydlí (viz `../dwellings/LICENSES.md`) + `textures/terrain/types/temperate/mud_01.png`, `../shoreline_stoney_a.png`; koš `meshes/props/wrld_basket_b.dae` + `textures/skins/props/basket_celt_1.dds`               |
| `kovar.glb`              | atlas obydlí + `mud_01.png`, `../shoreline_stoney_a.png`; koš `meshes/props/wrld_basket_a.dae` + `textures/skins/props/basket_celt_1.dds`                                                                                 |
| `tesar.glb`              | atlas obydlí (kůra trámů `celt_struct.dds` na kozlíky, trámy a kola, čela polen na hobliny) – bez dalších zdrojů                                                                                                          |
| `lukar.glb`              | atlas obydlí (kůra trámů `celt_struct.dds` na kozlíky, luk a polena, čela polen, slámový kotouč terče) – bez dalších zdrojů; vlastní tvar (luk, svazky šípů, terč na trojnožce podle `training_ground.py` – vlastní, CC0) |
| `uhlir.glb`              | atlas obydlí s mechem místo slámy: `textures/terrain/types/temperate/grass_04.png`, `forestfloor_003.png`, `mud_01.png`; koše `meshes/props/wrld_basket_a.dae` + `basket_celt_1.dds`                                      |
| `milir.glb`              | stejný atlas jako `uhlir.glb` (zem milíře z `mud_01.png` a `grass_04.png`, věnec polen z `celt_struct.dds`); koš `meshes/props/wrld_basket_a.dae` + `basket_celt_1.dds`                                                   |
| `pristresek-hrncir.glb`  | přístřešek nadzemní dílny (vypletený a roubený dům, workshops.md) – atlas obydlí a řemesel jako u `hrncir.glb`, vlastní tvar (sloupky, krokve, došky, pec, kruh, police, hrnce; bez cizích souborů)                       |
| `pristresek-kovar.glb`   | totéž – výheň, kovadlina, uhlí, koryto, železo; koš `meshes/props/wrld_basket_a.dae` + `basket_celt_1.dds` jako u `kovar.glb`                                                                                             |
| `pristresek-tesar.glb`   | totéž – kozlíky, trámy, špalek se sekerou, kola a hobliny z atlasu obydlí jako u `tesar.glb`                                                                                                                              |
| `pristresek-uhlir.glb`   | totéž – přístřešek nad volnou hromadou bukových polen (`celt_struct.dds`, čela polen z atlasu obydlí)                                                                                                                     |
| `milir-zemnice.glb`      | zemnice uhlíře u milíře (workshops.md) – atlas s mechem jako u `uhlir.glb` (pás `turf` z `grass_04.png` a `mud_01.png`, kulatina z `celt_struct.dds`), vlastní tvar                                                       |
| `pristresek-lukar.glb`   | přístřešek nadzemní dílny lukaře – kozlíky, luk, polena, svazky šípů a terč z atlasu obydlí jako u `lukar.glb`, vlastní tvar (bez cizích souborů)                                                                         |
| `construction-lukar.glb` | díly staveniště lukaře (`lukar-…`, `pristresek-lukar-…`) – stejné zdroje jako `lukar.glb`, `pristresek-lukar.glb`                                                                                                         |
| `construction.glb`       | díly staveniště hrnčíře, kováře a tesaře, díly přístřešků `pristresek-*` a rekvizity (kameny, hlína) – stejné zdroje jako `hrncir.glb`, `kovar.glb`, `tesar.glb`, `pristresek-*.glb`                                      |
| `construction-moss.glb`  | díly staveniště uhlíře, milíře a zemnice u milíře (`milir-zemnice-*`) – stejné zdroje jako `uhlir.glb`, `milir.glb` a `milir-zemnice.glb`                                                                                 |

Jámu se schody, ve které hrnčíř, kovář, tesař (jáma polozemnice) a uhlíř (jáma zemnice) stojí, kreslí
scéna (`apps/web/lib/scene/dwelling-pit.ts`) s texturou bahna z terénu.
