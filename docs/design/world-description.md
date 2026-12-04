# Popis světa – co hráč o světě ví

Stav: **návrh – probírá se s Martinem po bodech** (4. 12. 2026). Martinova slova citovaná s datem,
ostatní návrh Clauda.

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
  „**Na sever:** Den cesty po stezce leží ves rodu Vršovců. Za ní stezka přechází řeku brodem.
  **Proti proudu řeky:** Dva dny cesty je ves s kovářem. Dál jsme nebyli. **Na jih:** Les
  a kopce, nikdo z nás tam nebyl.“ Text se skládá sám z toho, co rod ví, a doplňuje se, jak jeho
  lidé chodí po světě.

- **Kam odejde syn s novou vsí** – Martin 4. 12. 2026 (na návrh, ať hráč vybírá z míst popisu):
  „Ať se vybere místo automaticky, co nejblíž původní vsi“ – beze změny proti dnešku, popis světa
  k výběru místa neslouží.

## Otevřené otázky

(probírají se po jedné)

## Rozhodnutí

| Rozhodnutí                                                                                    | Kdo                                |
| --------------------------------------------------------------------------------------------- | ---------------------------------- |
| Grafická mapa celého světa jen ve vývojovém módu; hráč mapu nevidí, jen slovní popis          | Martin, 4. 12. 2026                |
| Kostra světa má dvě podoby – grafickou (vývojový mód) a textovou (hráči)                      | Martin, 4. 12. 2026                |
| Rod ví o světě z vlastních cest, z okolí svých vsí a z vyprávění kupců; znalost může zastarat | Martin, 4. 12. 2026 (návrh Clauda) |
| Popis okolí jako text po směrech v liště vedle Kroniky („Ano, takhle“)                        | Martin, 4. 12. 2026 (návrh Clauda) |
| Místo pro ves syna se vybere automaticky co nejblíž původní vsi                               | Martin, 4. 12. 2026                |
