// SpriteManager pro scénu – vždy odsud, ne přímo z Babylonu (hlídá __tests__/sprite-manager.test.ts).
// Babylon zapisuje metody sprajtů do `Scene.prototype` (RegisterSpriteSceneComponent) až
// v konstruktoru prvního SpriteManageru; minifikátor produkčního buildu tělo registrace vložil
// do konstruktoru, takže funkce na prototypu sdílely kontext konstruktoru s `this` – první
// SpriteManager stránky (a přes něj celá stará scéna vsi, pole i stav vsi) zůstal v paměti navždy.
// Import s vedlejším účinkem registraci spustí při načtení modulu, mimo jakýkoli konstruktor.
import '@babylonjs/core/Sprites/spriteSceneComponent';

export { SpriteManager } from '@babylonjs/core/Sprites/spriteManager';
