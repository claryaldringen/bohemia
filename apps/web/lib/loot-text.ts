import type { RaidLoot } from '@bohemia/game';
import { formatAnimals, formatInteger } from './village-format';

// Výčet kořisti a seznamů pro texty (kronika nájezdu, upozornění o návratu výpravy). Čistý modul.

/** Kořist po položkách: „400 kg obilí“, „6 ovcí“ (nulové chybí). */
export function lootItems(loot: RaidLoot): string[] {
  const food: [number, string][] = [
    [loot.grainKg, 'obilí'],
    [loot.legumesKg, 'luštěnin'],
    [loot.meatKg, 'masa'],
    [loot.cheeseKg, 'sýra'],
  ];
  const items = food
    .filter(([kg]) => Math.round(kg) > 0)
    .map(([kg, what]) => `${formatInteger(kg)} kg ${what}`);
  // víno z domů a sklepů, svíčky z kostela (plán 2026-12-10-church-attack – Úloha 10)
  if (Math.round(loot.wineL ?? 0) > 0) items.push(`${formatInteger(loot.wineL ?? 0)} l vína`);
  if (Math.round(loot.waxKg ?? 0) > 0) items.push(`${formatInteger(loot.waxKg ?? 0)} kg vosku`);
  for (const species of ['sheep', 'goat', 'pig', 'cow'] as const) {
    const animals = formatAnimals({ [species]: loot.livestock[species] });
    if (animals !== '') items.push(animals);
  }
  return items;
}

/** Výčet „a, b a c“. */
export function listText(items: readonly string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} a ${items.at(-1)!}`;
}
