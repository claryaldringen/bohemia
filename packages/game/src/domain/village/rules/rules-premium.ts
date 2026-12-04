// Účinky prémiových krajin přes existující mechaniky (část rozdělených pravidel, rozcestník je
// rules.ts).
import { IRON } from './rules-crafts';

// premium-landscapes.md – Typy krajin, sloupec „Hned“ (čísla z plánu účinků, návrh Clauda; velikost
// výhody se doladí kalibrací – premium-landscapes.md, Kalibrace):
// - Bohatá železná ruda (krevel): z kg rudy `richOreBloomPerKg` kg železné houby místo bahenní rudy
//   (IRON.bloomPerOreKg; Martin 4. 12. 2026: „Výtěžnost bahenní rudy byla 10 - 20%, výtěžnost
//   krevelu byla 30 - 45%“, na návrh Clauda – krevel 37 %, práce a uhlí tavby podle rudy v peci –
//   „ano“): kovář na rudišti assetu nasype do pece na kg houby `richOre` (0,15 ÷ 0,375 = 0,4) ×
//   rudy a tavba stojí 0,4× práce a uhlí (crafts.md – Kovář – houba, hřivny a vybavení);
// - Dobrá keramická hlína: hrnčíř na hliništi assetu potřebuje poloviční hlínu na kg keramiky –
//   tím i poloviční kopání a nošení (crafts.md – Hlína hrnčíře) – `fineClay`;
// Teplé jižní svahy a posvátná místa zanikly (Martin 2. 12. 2026 – premium-landscapes.md,
// Kalibrace); víno později dá na jižním svahu dvojnásobný výnos.
const RICH_ORE_BLOOM_PER_KG = 0.375;
export const PREMIUM_EFFECTS = {
  richOreBloomPerKg: RICH_ORE_BLOOM_PER_KG,
  richOre: IRON.bloomPerOreKg / RICH_ORE_BLOOM_PER_KG,
  fineClay: 0.5,
} as const;
