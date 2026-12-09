// Slova pro jména řek (world-skeleton.md – Jména řek, návrh Clauda): jen data, žádná pravidla.
// Jméno = kořen + přípona. Kořeny jsou staročeská slova krajiny, stromů, půdy a vody – vždy
// samohláska a jedna souhláska na konci (b, d, l, m, n, p, r, s, t, z), aby šly se všemi
// příponami. Přípony obvyklých říčních jmen dávají jen tři vzory skloňování: ženský rod na -a
// (Brodava – Brodavy), na -e (Lipice – Lipice) a přídavné jméno na -á (Lipná – Lipné).
// Seznamy jen doplňovat na konec – změna pořadí přejmenuje řeky všech světů.

/** Kořeny jmen řek (staročeská slova). */
export const RIVER_NAME_ROOTS: readonly string[] = [
  'Brod',
  'Běl',
  'Dub',
  'Lip',
  'Jasen',
  'Javor',
  'Kal',
  'Kamen',
  'Les',
  'Bor',
  'Zlat',
  'Stud',
  'Jíl',
  'Brez',
  'Hlin',
  'Pís',
  'Skal',
  'Ryb',
  'Rud',
  'Lom',
  'Chlum',
  'Dol',
  'Star',
  'Lub',
  'Mut',
  'Hval',
  'Ber',
  'Jar',
  'Slat',
  'Mez',
  'Pěn',
  'Šum',
  'Svět',
  'Vir',
  'Ples',
  'Prut',
  'Zor',
  'Hor',
  'Hrad',
  'Dar',
  'Sad',
  'Úval',
  'Topol',
  'Klen',
  'Mlad',
  'Tis',
  'Lad',
  'Hlub',
];

/**
 * Přípony říčních jmen. Přípona, která začíná stejným písmenem, jakým končí kořen, se s ním
 * nespojí (Jasen + nice, Jasen + ná); „r“ před -ice změkne na „ř“ (Bor + ice = Bořice).
 */
export const RIVER_NAME_SUFFIXES: readonly string[] = [
  'ava',
  'ice',
  'nice',
  'ina',
  'ka',
  'ovka',
  'ná',
];

/** Jména, která se nepoužijí – skutečné známé řeky a pohoří, běžná slova a osobní jména. */
export const RIVER_NAME_EXCLUDED: readonly string[] = [
  'Kamenice',
  'Šumava',
  'Berná',
  'Studnice',
  'Světnice',
  'Darina',
  'Zorka',
  'Hlubina',
  'Ladná',
  'Hořice',
];
