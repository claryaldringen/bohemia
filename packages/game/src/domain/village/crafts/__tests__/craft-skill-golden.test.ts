import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../../calendar';
import { foundVillage } from '../../core/actions';
import { advanceVillage } from '../../core/simulate';
import type { Person, VillageState } from '../../types';
import { withBuiltFirstDwelling, withoutNoticeChronicle } from '../../__tests__/village-fixtures';

// Učení řemesla a kování vozů (crafts.md – Učení řemesla, wagons.md – Kování vozů): ves bez dílen
// se nemění bit po bitu – lidé nemají praxi, vůz se spřežením jezdí jako dřív. Otisk stavu po dvou
// letech je spočítaný kódem před učením řemesla (commit před zavedením praxe). Rok vozů po dnech

// Snopy a výmlat hned po žni (production-chains.md – Humno, 20. 10. 2026): ves bez pole nesklízí –
// přibude jen značka nové vsi `sheaves` (prázdné snopy), stav bez ní vyšel stejně jako předtím.
// Obilné jámy (production-chains.md – Obilné jámy, 20. 10. 2026): ves bez výmlatu jámy nekope –
// přibude jen značka nové vsi `grainPits` (žádné jámy), zásoby leží doma jako dřív.

/**
 * Stav v podobě z doby před hřivnami (production-chains.md – Kovář): nástroje ve vybavení
 * domácností zpět do zásoby nástrojů `crafts.toolsKg` – ves bez kováře se jinak nemění, otisk
 * zůstal.
 */
/** Kopie objektu bez klíčů `keys` (pořadí ostatních klíčů zůstane). */
function withoutKeys(value: object, keys: readonly string[]): Record<string, unknown> {
  const copy: Record<string, unknown> = { ...(value as Record<string, unknown>) };
  for (const key of keys) delete copy[key];
  return copy;
}

function legacyShape(state: VillageState): unknown {
  const { toolEquipmentKg, ...rest } = state;
  const c = rest.crafts;
  return {
    ...rest,
    // jména lidí a v zápisech kroniky (population.md – Jména) – jen záznam, simulace je nečte
    people: rest.people.map((p) => withoutKeys(p, ['name'])),
    // zásoba u sklizně a počet obyvatel (kronika, 17. 11. 2026) jsou jen zápis – otisk řemesel je neměří
    chronicle: rest.chronicle.map((e) =>
      withoutKeys(e, ['name', 'personId', 'female', 'stock', 'population']),
    ),
    crafts: c && {
      charcoalKg: c.charcoalKg,
      toolsKg: toolEquipmentKg ?? 0,
      potteryKg: c.potteryKg,
      ...(c.woodToolsKg !== undefined ? { woodToolsKg: c.woodToolsKg } : {}),
      ...(c.ironBarsKg ? { ironBarsKg: c.ironBarsKg } : {}),
    },
  };
}

const at = (year: number, month: number, day: number): number => dayIndexOf({ year, month, day });
const DAY = at(601, 3, 1);

function hash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16);
}

const person = (id: number, years: number, dwellingId: number, sex: Person['sex']): Person => ({
  id,
  bornDay: DAY - Math.ceil(years * 365.25) - 10,
  dwellingId,
  sex,
});

/** Ves bez dílen – jedna domácnost, nástroje a nádoby koupené dřív, spřežení s vozem. */
function village(): VillageState {
  const s = withBuiltFirstDwelling(
    foundVillage({ seed: 11, day: DAY, dwellingPosition: { x: 0, z: 0, rotation: 0 } }),
  );
  s.people = [
    person(2, 30, 1, 'male'),
    person(3, 28, 1, 'female'),
    person(4, 12, 1, 'male'),
    person(5, 16, 1, 'male'),
    person(6, 9, 1, 'female'),
  ];
  s.constructions = [];
  s.storesKg = 8_000;
  s.lastDay = DAY;
  s.nextId = 1000;
  s.crafts = { charcoalKg: 0, potteryKg: 10 };
  s.toolEquipmentKg = 10;
  s.pens = [
    {
      id: 900,
      cell: { x: 8, y: 9 },
      x: -22.5,
      z: -7.5,
      builtDay: DAY - 800,
      team: { readyDay: DAY - 10 },
      training: null,
    },
  ];
  s.carts = [{ id: 1, kind: 'two-wheel', builtDay: DAY - 10 }];
  return s;
}

describe('ves bez dílen beze změny (crafts.md – Učení řemesla)', () => {
  it('stav po dvou letech jako před učením řemesla a kováním vozů', () => {
    const next = advanceVillage(village(), DAY + 730, null);
    expect(next.people.length).toBeGreaterThan(3);
    expect(next.people.some((p) => 'practice' in p)).toBe(false);
    // příznak převodu dosahů čtyřkoláku (wagons.md – Co se vozí a na čem) – jen značka ve stavu;
    // pár a domy před svatbou v kronice (kinship.md – Svatba ve scéně) – jen zápis pro scénu
    const marks = new Set([
      'fourWheelOffRoad',
      'groomId',
      'brideId',
      'groomFromDwellingId',
      'brideFromDwellingId',
      // prázdné snopy nové vsi (production-chains.md – Humno) – bez sklizně jen značka
      'sheaves',
      // nová ves bez jam (production-chains.md – Obilné jámy) – bez výmlatu se nic neukládá
      'grainPits',
      // ves bez rodu (lord.md – Rod vojvody) – přibude jen značka `dynasty`
      'dynasty',
      // správce vsi (steward.md – Stav správce) – vypnutý, jen značka `steward`
      'steward',
      // značka převodu na osevní postup (fields.md – Osevní postup po dílech, bod 7)
      'sowingRotation',
      // zvěř vsi (wildlife.md) – přibyl klíč `wildlife`; v rámci dne ovlivňuje i simulaci, ale zlatý běh ji neprojeví
      'wildlife',
      // kusy poražené dnes (hlášení pro scénu – LivestockState.slaughtered) – simulace je nečte
      'slaughtered',
      // věk zemřelého v události úmrtí (happiness.md – Co ubírá) – jen zápis do kroniky
      // postavení zemřelého a vrácených z tažení (Martin 15. 11. 2026: „Ve věku 64 let zemřel sedlák
      // Bořivoj.“) – jen zápis do kroniky
      'estate',
      'age', // hash 3bd10c3d: úmrtí podle věku mění štěstí (a tím práci), jinak shodné s f0150b51
      // hash f78f3f13 (25. 10. 2026): porody brzdí jen energie, ne pestrost – víc porodů
      // hash 1661516a (25. 10. 2026): stáda jen na seno, které ves stihne posekat (oxen.md – Stáda
      // podle práce na seč) – zápis volné práce na seč, menší stáda po první sezóně, otava se
      // stropem práce, nouzová porážka ovce před kravami
      // hash 39b51dd8 (25. 10. 2026): jen přejmenování plánu na hospodářský rok (`season`, `crops`) –
      // bez klíčů `plan` a `season` zůstal 46b42f4f
      // osivo ze zásob při setí (fields.md – Úroda, Osivo ze zásob, 27. 10. 2026) – zlatá ves má
      // zásoby nad pojistkou, setí osivo neomezí a bez nových klíčů vyšel stav stejně (8498535)
      'armsCapped', // příznak převodu stropů výcviku (war.md – Síla), do stavu nic nemění
      'archeryBows', // příznak převodu luků mužů rodu (archery.md – Pravidla 9), do stavu nic nemění
      'seedKg',
      'seedWaitingKg',
      'seedFloorKg',
      // hromada osiva okna setí (fields.md – Osivo bez cíle osevu, 9. 11. 2026)
      'sowingSeed',
      // výběr dílů z posledního dne s místem na čele (fields.md – Postup práce po dílech, výkon)
      'selection',
      // ruce pro výmlat dne (production-chains.md – Humno, Výhled jídla; 2. 11. 2026) – podle nich
      // výhled výmlatu do konce okna
      'threshHands',
      // zboží vsi – kůže, kožešiny, med a vosk (hides-honey.md): zásoby, potřeba a várky; práci
      // na zpracování kůží hlídá zbytek otisku (oka a ryby z toho, co po ní zbude)
      'wares',
    ]);
    // trvalé stavy z upozornění do kroniky (absence.md, 9. 11. 2026) – jen zápis, simulaci nemění
    const stripped = JSON.stringify(
      legacyShape(withoutNoticeChronicle(next)),
      (key, value: unknown) => (marks.has(key) ? undefined : value),
    );
    // hash 5e3b6c4c (26. 10. 2026 (W3 šelmy; wildlife.md – Vlci na dobytku): vlčí díl ztrát jen venku a medvěd bere prasata, takže stáda jdou po dnech jinak; dřív 39b51dd8); 26. 10. 2026 podruhé (oprava po recenzi W3): medvěd bere jen z prasat nad chovný pár a kronika šelem jde po měsících (jiné události kroniky), dřív 5e3b6c4c)
    // hash 89e5e1ce (26. 10. 2026 (W4 psi dvorce a velký lov rodu; wildlife.md – Psi, Lov rodu): obilí psů dvorce se sije z pole a pěší lovci a odešlí synové chybí v den lovu v práci vsi, takže se mění sklizeň, plán osevu a stav zvěře; dřív 5362ef6)
    // hash c98b44a4 (26. 10. 2026, oprava po recenzi W4): psi dvorce vznikají hned (ne až 1. 5.), rodina na poli neloví a slabý jezdec jde pěšky – jiný lov, obilí psů a práce vsi; dřív 89e5e1ce
    // hash 7fc9acc1 (26. 10. 2026, W7 ryby a oka; wildlife.md – Drobná zvěř a ryby): vesničané chytají ryby a zajíce z volné práce (nebo při hladu před stavbami), maso jde do zásoby bez porážky – jiná práce vsi, zásoby a stav zvěře; dřív c98b44a4
    // hash 673f1d6b (26. 10. 2026, oprava po recenzi W7): roční kvóta ryb a zajíců, čerstvé maso a brzda letošním úlovkem – jiný úlovek, jídlo a stav zvěře; dřív 7fc9acc1
    // hash 8498535 (26. 10. 2026, závěrečná oprava zvěře): drobná zvěř loňska se do chuti na bílkoviny nepočítá, jen letošní – jiný úlovek ryb a jídlo; dřív 673f1d6b
    // hash 52acb247 (9. 11. 2026, len z polí vyřazený – fields.md, Zahrádka u obydlí): plán bez dílů lnu, jař místo nich, oděv ze zahrádek – jiný osev, práce a štěstí; dřív 8498535
    // hash 5a2a134f (9. 11. 2026, skladba dne podle období – population.md: venkovní práce podle
    // délky dne, poloviční minimum ve žních, dříví v zimě, se sněhem bez vody): jiná práce, osev
    // a zásoby; dřív 52acb247
    // hash 7450793f (9. 11. 2026 večer, len zpět na poli – fields.md, Len): díly lnu do potřeby na
    // oděv, trhání v srpnu za žněmi obilí, zahrádka jen luštěniny – jiný osev, práce a štěstí; dřív
    // 5a2a134f
    // hash 84a9a56 (10. 11. 2026, zima bez sena – diet.md a oxen.md, Zima bez sena): seč srpem
    // (menší seno z volné práce `mowCapacityKg`, dražší vůl `oxCost`), stádo žere jen ve sněhu
    // (`herdNeedKg`); stáda, lidé a zásoby beze změny; dřív 7450793f
    // hash c4d44549 (14. 11. 2026, kůže a kožešiny – hides-honey.md, Zpracování v domácnosti):
    // domácnosti v zimě zpracují kůže a kožešiny ze zbytku práce napřed, ryby a oka dostanou
    // jen to, co zbude – jiný úlovek a jídlo; dřív 84a9a56
    // hash f80dba91 (14. 11. 2026, ves jí med z klátů – hides-honey.md, Klát u obydlí): med šetří
    // obilí (zásoby, jídlo) a ubírá podíl jídla z pole (výhled zásob k sklizni); dřív c4d44549
    // hash 37d0dc91 (14. 11. 2026, stavby staví muži – population.md, Práce, „D24 ano“): denní práci
    // nesou napřed ženy, na stavby jde jen práce mužů, která zbude; dřív 84a9a56 (a 950adf1f)
    // hash 5b765f59 (14. 11. 2026, sloučení zboží vsi s D24): obojí mění práci a jídlo vsi; dřív
    // f80dba91 (zboží bez D24) a 37d0dc91 (D24 bez zboží)
    // hash c8944200 (14. 11. 2026, kůže a kožešiny zpracují jen ženy z volného času – population.md,
    // Práce, Stavby staví muži): zpracování čeká na volnou práci žen, oka a ryby dostanou volnou
    // práci mužů – jiný úlovek a jídlo; dřív 5b765f59
    // hash 410d1b2d (17. 11. 2026, D91 (Martin 17. 11. 2026: „psi ať nic nespotřebovávají“ a maso krávy 120 → 130 kg): psi dvorce už nejedí obilí a z porážky je víc masa – jiné zásoby a jídlo; dřív c8944200)
    // 18. 11. 2026 – strava po vrstvách, úloha 1; dřív 410d1b2d
    // 18. 11. 2026 – strava po vrstvách, úloha 2; dřív 4d550d32
    // 18. 11. 2026 – strava po vrstvách, úloha 3; dřív 1625db9b
    // 18. 11. 2026 – strava po vrstvách, úloha 4 (porážka celý rok); dřív 13c48149
    // 18. 11. 2026 – D98 uzené rozložené do zkažení (díl uzeného do konce masa, letní porážka podle
    // dnešního dílu); dřív db2944d6
    // 18. 11. 2026 – D98 kolo 1 – rozložená jen zásoba z porážky 1. 11.; dřív c976a3a
    // 23. 11. 2026 – konec smyšlených sousedů (markets.md – Pravidla 1), úloha 3: ves bez dílen už
    // 15. 11. nekupuje nástroje, keramiku ani dřevěné nářadí u sousedů; dřív 6988f81
    expect(hash(stripped)).toBe('2be8ef10');
  }, 120_000);
});
