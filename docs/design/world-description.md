# Popis světa – co hráč o světě ví

Stav: **ve hře** (5. 12. 2026, větev `feat/boats`; kód: [world.md](../code/world.md) – Popis světa,
[web-ui.md](../code/web-ui.md) – Panel Svět; plán:
[2026-12-04-world-description.md](../superpowers/plans/2026-12-04-world-description.md)). Martinova
slova citovaná s datem, ostatní návrh Clauda.

## Zadání

- Martin 4. 12. 2026 (k mapě světa pro hráče): „Představuju si to takhle - kdokoliv v dev módu si
  bude moci zobrazit celou grafickou mapu kompletního světa - to se bude hodit pro ladění. Hráči
  mapu neuvidí, protože v té době mapy nebyly. Uvidí jen její slovní popis.“
- Na příklad popisu („Dva dny cesty proti proudu řeky leží ves rodu Slavníkovců. Za ní je brod
  a stezka vede do hor k průsmyku.“): „Ano. Vlastně ta kostra světa, jak ji máme teď bude mít dvě
  reprezentace - grafickou (vidí dev) a textovou (vidí hráči)“.

## Pravidla

- **Grafická mapa světa** – jen ve vývojovém módu (ladění): celá kostra světa (řeky, brody,
  stezky, průsmyky), vsi hráčů i NPC, karavany, mýto. Navazuje na vývojovou stránku kostry
  (`/dev/skeleton`).
- **Hráč mapu nevidí.** O světě ví jen to, co jeho rod zná, a dostane to **slovy** – ve dnech cesty
  a podle orientačních bodů (řeka, proti proudu / po proudu, brod, stezka, průsmyk, les, ves rodu…),
  ne v souřadnicích.

- **Odkud rod o světě ví** (návrh Clauda, Martin 4. 12. 2026: „Ano“):
  - **vlastní cesty** – mapy, kudy prošli jeho lidé (výjezd, výpravy, vojska, zásilky, trh),
  - **okolí** – sousední mapy jeho vsí (z doslechu a z lovu),
  - **kupci** – když projdou vsí, vyprávějí o své cestě po stezce oběma směry (další ves, brod,
    průsmyk).
    Co rod jednou zjistí, ví dál – může to ale zastarat (ves mezitím zanikla), dokud tam znovu
    nikdo nedojde.

- **Kde ho hráč čte** (návrh Clauda, Martin 4. 12. 2026: „Ano, takhle“): v liště vedle ikony
  Kroniky druhá ikona (svitek s větrnou růžicí); po kliknutí text o okolí po směrech, např.
  „**Na sever:** Den cesty po stezce leží ves Hrušov, vládne jí Bořivoj. O dva dny dál stezka
  přechází řeku brodem. **Proti proudu řeky:** O den dál se do řeky vlévá jiná řeka. Dál jsme
  nebyli.“ (věty se skládají jako vyprávění: vzdálenost u každé mapy, ráz okolí krajem po
  směrech). Text se skládá sám z toho, co rod ví, a doplňuje se, jak jeho
  lidé chodí po světě.

- **Kam odejde syn s novou vsí** – Martin 4. 12. 2026 (na návrh, ať hráč vybírá z míst popisu):
  „Ať se vybere místo automaticky, co nejblíž původní vsi“ – beze změny proti dnešku, popis světa
  k výběru místa neslouží.

- **Ves syna beze změny** (Martin 4. 12. 2026 výš): ověřeno proti kódu – `sonCellNear` bere políčko
  co nejblíž původní vsi, jen uvnitř hranice světa ([world.md](../code/world.md) – Ves syna);
  popis světa k výběru místa neslouží.

## Vztah k rodu (Martin 11. 12. 2026)

Martin 11. 12. 2026: „Jak na mapě světa poznám, která území jsou moje, která mých vazalů, která
neutrální a která nepřátelská?“ – na návrh Clauda „Ano“:

- **Popis světa** u známé vsi doplní vztah k rodu hráče, jen když nějaký je: „naše ves“ (ves
  vlastního rodu), „vládne jí náš vazal Bořivoj“ (vazal kdekoli pod rodem ve stromu vazalství),
  „vládne jí náš pán Bořivoj“ (pán kdekoli nad rodem – „Pán mého pána je i můj pán“), „vládne jí
  nepřítel Bořivoj“ (rod ve válce s rodem hráče). Ostatní vsi beze slova vztahu (neutrální). Vztah
  je dnešní (vazalství a války teď), ves sama ze zprávy rodu (může zastarat).
- **Vývojová mapa světa** barví sídla podle vztahu k vybranému rodu (`?house=`, výchozí vlastní):
  vlastní, vazal, pán, nepřítel, ostatní hráči, NPC – s legendou.

## Otevřené otázky

Žádné.

## Rozhodnutí

| Rozhodnutí                                                                                                                                      | Kdo                                          |
| ----------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| Grafická mapa celého světa jen ve vývojovém módu; hráč mapu nevidí, jen slovní popis                                                            | Martin, 4. 12. 2026                          |
| Kostra světa má dvě podoby – grafickou (vývojový mód) a textovou (hráči)                                                                        | Martin, 4. 12. 2026                          |
| Rod ví o světě z vlastních cest, z okolí svých vsí a z vyprávění kupců; znalost může zastarat                                                   | Martin, 4. 12. 2026 (návrh Clauda)           |
| Popis okolí jako text po směrech v liště vedle Kroniky („Ano, takhle“)                                                                          | Martin, 4. 12. 2026 (návrh Clauda)           |
| Místo pro ves syna se vybere automaticky co nejblíž původní vsi                                                                                 | Martin, 4. 12. 2026                          |
| Vztah k rodu u vsí: popis řekne „náš vazal“, „náš pán“, „nepřítel“ (jen když vztah je); vývojová mapa barví sídla podle vztahu k vybranému rodu | Martin, 11. 12. 2026 („Ano“ k návrhu Clauda) |

## Rozhodnutí plánu (návrh Clauda, 5. 12. 2026 – ve hře)

Doplňky, které Martin neřekl a plán je potřeboval (číslování podle plánu
[2026-12-04-world-description.md](../superpowers/plans/2026-12-04-world-description.md)).

1. **Zpráva o mapě** nese den, zdroj (vlastní cesta, okolí, kupci), snímek sídla (vsi, jméno
   a pán ke dni zprávy) nebo „nikdo tu nebydlí“ a případně ráz krajiny. **Rody nemají jméno** –
   popis jmenuje ves a pána („ves Hrušov, vládne jí Bořivoj“); jméno rodu by byla nová mechanika.
2. **Sloučení:** novější den vyhraje; při shodě dne vlastní cesta před okolím před kupci; ráz
   krajiny zůstane z novější zprávy, která ho má. Výsledek nezávisí na pořadí příchodu zpráv.
3. **Vlastní cesty:** výjezd, výpravy a tažení zapíšou mapy, kudy prošli; **výprava na trh
   a zásilka znají cestu už při odeslání** (cíl rod zná z přehledu trhu).
4. **Okolí = mapa vsi a 8 sousedních map** každé živé vsi rodu; zapíše se při otevření popisu,
   po zániku vsi zůstane, jak bylo naposled.
5. **Kupci vyprávějí o všem, čím prošli** (Martin 5. 12. 2026 na návrh omezit vyprávění na mapy do
   30 dní cesty: „Ať vypráví o všem, čím prošli“) – od průsmyku, kterým vjeli (nebo od místa, kde
   se otočili), po mapu zastávky; kam teprve jedou, nevyprávějí. Ves na hlavní stezce tak za pár
   let zná velký kus sítě stezek a popis je dlouhý (panel se posouvá, nezkracuje se – žádná mez
   navíc). Stav vsí na trase vědí z doby zastávky.
6. **Správce cizí vsi popis nevidí** – znalost rodu je soukromá; ves v odříznuté krajině má
   ikonu zašedlou („Kolem je jen odříznutá krajina.“).
7. **Úseky** v pevném pořadí: stezky z mapy vsi podle strany (sever, východ, jih, západ), řeka
   proti proudu a po proudu, pak ostatní známá místa po stranách.
8. **Co popis jmenuje:** ves, pána, brod, rozcestí, průsmyk, soutok, hranici a ráz krajiny okolí –
   **ne mýto, karavany, lidi ani stavby.**
9. **Dny cesty** = počet map tempem výprav (`typicalTravelDays` – 1 mapa 6 dní, 3 mapy 16; travel.md), slovy do deseti, dál číslem. (Původně den na mapu – změna s tempem cest mezi vsemi, 6. 12. 2026.)
10. **Zastaralost:** zpráva starší než 365 dní nese rok; zpráva kupců začíná „Kupci vyprávějí, že …“.
11. **Ráz krajiny** (les, háje, louky; rovina, kopce, hory) jen tam, kde je krajina po ruce (výjezd,
    tažení, okolí); kupci ráz nevyprávějí.
12. **Lišta:** svitek s větrnou růžicí vpravo od Kroniky, popisek „Svět“, **bez klávesové
    zkratky** (všechna písmena jsou obsazená stavbami, kamerou a panely J, U); panel jako Kronika.
    Od 8. 12. 2026 je Svět záložkou knihy v liště spolu s Kronikou a Upozorněními (Martin: „Pojďme
    to sloučit do jedné knihy se záložkami“; `docs/code/web-ui.md` – Kniha).
13. **Vyprávění vět** (oprava po prvním provedení): vzdálenost u každé mapy („Den cesty …“, „O dva
    dny dál …“), ráz okolí krajem po směrech, ne šablona.
14. **Grafická mapa** `/game/world-map` jen s vývojovým módem (hranice, brány, řeky, stezky podle
    toku karavan, brody, sídla, karavany, znalost rodu); hráč ji nevidí.
