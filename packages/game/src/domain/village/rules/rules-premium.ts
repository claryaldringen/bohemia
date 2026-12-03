// Účinky prémiových krajin přes existující mechaniky (část rozdělených pravidel, rozcestník je
// rules.ts).

// premium-landscapes.md – Typy krajin, sloupec „Hned“ (čísla z plánu účinků, návrh Clauda; velikost
// výhody se doladí kalibrací – premium-landscapes.md, Kalibrace):
// - Bohatá železná ruda: kovář, který kope na rudišti assetu, potřebuje 4 kg rudy na kg nástrojů
//   místo 8 (crafts.md – Uhlí a ruda kováře) – násobek rudy na kg houby `richOre`;
// - Dobrá keramická hlína: hrnčíř na hliništi assetu potřebuje poloviční hlínu na kg keramiky –
//   tím i poloviční kopání a nošení (crafts.md – Hlína hrnčíře) – `fineClay`;
// Teplé jižní svahy a posvátná místa zanikly (Martin 2. 12. 2026 – premium-landscapes.md,
// Kalibrace); víno později dá na jižním svahu dvojnásobný výnos.
export const PREMIUM_EFFECTS = {
  richOre: 0.5,
  fineClay: 0.5,
} as const;
