// Pomalé testy (desítky sekund až minuty) – běžné `npm run test` je nepouští, jedou v
// `npm run test:slow`. Při změně `domain/landscape`, `world/skeleton` nebo pravidel simulace vsi
// je nutné pustit obojí.
export const SLOW_TESTS: readonly string[] = [
  // pásma srovnatelnosti krajin (premium a kostra světa)
  'src/domain/landscape/**/__tests__/*band*.test.ts',
  // dlouhé běhy správce a simulace vsi (10 a 25 let, 80 let)
  'src/domain/village/steward/__tests__/steward-slow.test.ts',
  'src/domain/village/core/__tests__/simulate-slow.test.ts',
  // zlatý otisk vsi po 2. a 3. roce
  'src/domain/village/core/__tests__/village-golden-long.test.ts',
  // letní porážka ve zlaté vsi (stádo přes zimu)
  'src/domain/village/livestock/__tests__/summer-slaughter-golden.test.ts',
  // dvě vsi na sousedních mapách po tři roky (trh, vesničané, lidé, sňatky)
  'src/domain/village/trade/__tests__/market-neighbours-years.test.ts',
  // ves na stezce s kupci a soused s výpravami po tři roky (mince, zboží, objednaný meč, po kouscích)
  'src/domain/village/trade/__tests__/market-merchants-years.test.ts',
  // trh s otroky a kupci po tři roky (otroci jen s kupci ze světa, mince, nabídka, po kouscích)
  'src/domain/village/trade/__tests__/market-slaves-years.test.ts',
  // zlato po tři roky (rýžovník, šperkař, mincovna od 950, kupci; kontrolní běh bez mincovny)
  'src/domain/village/trade/__tests__/market-gold-years.test.ts',
  // tři vsi na stezce se světem karavan po dva roky (mýto, otočení, povodeň u brodu, most, po kouscích)
  'src/application/__tests__/caravans-years.test.ts',
  // ves u řeky s molem po dva roky (tesař dělá čluny, člun veze kámen, seno a snopy, po kouscích)
  'src/domain/village/crafts/__tests__/boats-years.test.ts',
  // ves s vinicí po dva roky (péče, vinobraní, pití a přijímání, štěstí, trh, po kouscích)
  'src/domain/village/buildings/__tests__/vineyard-years.test.ts',
  // nálet sarančat na ves zlatého otisku – rok bez úmrtí hladem
  'src/domain/village/disasters/__tests__/locusts-years.test.ts',
  // mor, dobytčí mor v květnu a v červenci a sarančata s líhněmi na vsi zlatého otisku (po kouscích)
  'src/domain/village/disasters/__tests__/contagion-years.test.ts',
];
