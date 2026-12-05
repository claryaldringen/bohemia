# Cesty mezi vsemi – tempo a zobrazení

Stav: **schváleno** – Martin 5. 12. 2026 (tabulka níž). Sjednocuje tempo všeho, co putuje mezi
vsemi a přes mapy, s výpravou, kterou hráč posílá po mapě.

## Proč

Po mapě dnes krok za krokem jdou jen výpravy hráče (výjezd vojvody, lidé na cestě, hlídky)
a vojsko ([výjezd vojvody](lord-control.md) – Pohyb, ≈ 4–6 herních dní na mapu). Ostatní cesty
mezi vsemi jsou výpočet „odchod – příchod“ podle počtu map a jsou mnohem rychlejší: obchodní
výprava den na mapu (k sousedovi ráno tam a večer zpět), zásilka dávky a lidé na robotu či ve
službě 2 dny na mapu, karavana kupců den na mapu, stěhování podle dnů chůze. Ve scéně pak karavana
po stezce klouže (mapu přejede za 86 s) a obchodní výprava jde krokem, který se simulací nesedí.

Martin 5. 12. 2026: „Karavana je obchodní výprava jako každá jiná, měla by tedy jet stejným tempem
a ve vsi se den zdržet“, „zpomal je na tempo výprav“, k obchodním výpravám „ano“, „ano, zpomal
i zásilky a stěhování“ a k tomu, zda všichni mají kráčet po mapě krok za krokem, nebo jet stejným
tempem a být vidět ve scéně: „2, stejné tempo a vidět je ve scéně“.

## Rozhodnutí Martina (5. 12. 2026)

| Rozhodnutí                                                                                                                                                                              | Kdo a kdy                                                               |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Karavana kupců je obchodní výprava jako každá jiná – jede stejným tempem a ve vsi, kde zastaví, se den zdrží                                                                            | „Karavana je obchodní výprava jako každá jiná…“                         |
| Tempo všech cest mezi vsemi = tempo pochodu výpravy hráče (po cestě a stezce rychleji jako výprava)                                                                                     | „zpomal je na tempo výprav“, „ano“, „ano, zpomal i zásilky a stěhování“ |
| Platí pro karavany, obchodní výpravy na trh (i k sousedovi – „ráno tam, večer zpět“ končí), zásilky dávek a stěhování                                                                   | tamtéž                                                                  |
| Cesty zůstávají výpočtem podle map a dnů (ne krok za krokem jako výprava hráče); scéna je na mapě, kterou hráč vidí, kreslí, jak jdou po cestě či stezce, v čase, který sedí s výpočtem | „2, stejné tempo a vidět je ve scéně“                                   |

## Pravidla

1. **Tempo.** Dny cesty přes mapu = délka cesty po mapě ÷ tempo pochodu výpravy (svižná chůze, po
   cestě a stezce × rychlost cesty – [výjezd vojvody](lord-control.md) – Pohyb). Vozy a dobytek
   jdou stejným tempem (Martin: „stejným tempem“). Jedno místo čísel pro všechny druhy cest
   (návrh Clauda).
2. **Kdo.** Karavany kupců ([obchod](markets.md) – Dálkové karavany), obchodní výpravy vsí na trh
   (vlastní i cizí, vesničané, správce, kovář, partner), zásilky dávek a darů
   ([vazalství](vassalage.md) – Doprava a cílová ves) a stěhování ([odchod](migration.md)).
3. **Zastávka karavany.** Ve vsi, kde karavana zastaví (tržní den), pokračuje až druhý den.
4. **Scéna.** Na mapě, kterou hráč právě vidí, se kreslí všechny tyto cesty, které mapou právě
   jdou – po cestě či stezce v čase podle výpočtu (vjezd a výjezd z mapy), bez popisků. Jako
   karavany kupců dnes ([scéna vsi](../code/scene-village.md) – Karavany kupců ve scéně).

## Otevřené

- Lidé na robotu, ve službě, na ochranu a pomoc jdou dnes stejnými 2 dny na mapu jako zásilka
  (`WORLD.travelDaysPerCell`) – zda zpomalit i je, se Martin zatím nevyjádřil.
- Hodnota prémiové krajiny v generátoru počítá i s obchodem karavan – zda ji přepočítat na nové
  tempo, rozhodne Martin podle měření (karavany tempem výprav).

## Navazuje

[Obchod](markets.md), [vazalství](vassalage.md), [odchod](migration.md),
[výjezd vojvody](lord-control.md), [hlídky](patrols.md) (hlídky na trase výprav bez chůze).
