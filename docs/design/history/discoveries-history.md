# discoveries – historie (neplatné sekce)

Sem patří části [discoveries.md](../discoveries.md), které přestaly platit; zachované doslova. **Nic z tohoto textu neplatí** – platný stav je v discoveries.md a [news.md](../news.md).

## Pravidla 2–4 a 7 – vznik u středu světa a šíření po mapách

Neplatí od 8. 12. 2026 (zprávy se šíří s lidmi – [news.md](../news.md), Martin 8. 12. 2026: „Ano“). Dřív v discoveries.md – Pravidla:

2. **Kde novinka vznikne:** na políčku nejvýš **6 políček** (8 směrů) od sídla prvního hráče –
   středu světa, odkud se svět zaplňuje (návrh Clauda). Je to nejstarší a nejhustěji osídlená část
   světa: první hráči tam sedí od spuštění a novinky vznikají nejdřív kolem roku 450 + 300 let, kdy
   je okolí dávno osídlené. Pevný poloměr nezávisí na tom, kolik hráčů přijde. Každá novinka má
   vlastní políčko, takže různé novinky přicházejí z různých stran.
3. **Šíření:** mapa ve vzdálenosti _d_ políček (sousedé i úhlopříčně – „okolní mapy“) novinku zná od
   roku vzniku + _d_ (Martin – „během jednoho roku … na okolní mapy“). Čistá funkce, žádná simulace
   ani stav světa – rok poznání každé mapy jde spočítat kdykoli. Příklad: vinice vznikne v roce 850
   na políčku (2, −1); ves o 10 map dál (např. na políčku (12, 5)) ji pozná 1. 1. 860.
4. **Kdo ji zná:** všechny vsi na mapě od 1. 1. toho roku – hráči i NPC.

5. **Nová ves** (syn, správce, stěhování) zná u každé novinky **dřívější z obou roků** – co znala
   stará ves a co zná nová mapa (Martin 4. 12. 2026: „Ano“ – na návrh „osadníci si znalost odnesou –
   nová ves zná vše, co znala stará, plus co zná nová mapa“). Osadníci nesou roky staré vsi
   (`Settlers.discoveries`).

## Převod uložených vsí

Neplatí od 8. 12. 2026 (news.md – Objevy z ciziny, bod 6). Dřív v discoveries.md:

- Ves uložená před novinkami dostane roky své mapy při prvním načtení. Novinku, jejíž pevný rok už
  prožila (dřív ji uměla), si ponechá od toho pevného roku, je-li dřívější (návrh Clauda) – nic, co
  hráč už stavěl, mu nezmizí.
- Ves bez roků novinek (testy, kalibrace, ves ještě nenačtená) zná novinky od prostředního roku –
  zlaté otisky vsí se nemění.
