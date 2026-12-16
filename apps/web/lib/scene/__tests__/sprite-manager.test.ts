import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Scene } from '@babylonjs/core/scene';
import { describe, expect, it } from 'vitest';
import { SpriteManager } from '../sprite-manager';

// Babylon zapisuje metody sprajtů do `Scene.prototype` až v konstruktoru prvního SpriteManageru;
// minifikátor produkčního buildu tělo registrace vložil do konstruktoru, takže metody na
// prototypu držely kontext konstruktoru – první SpriteManager stránky (dým první vsi) i s celou
// scénou, rendererem polí a stavem vsi navždy (+190 MB haldy po návratu z mapy, CR 2. kola).
// Registrace proto běží při načtení modulu sprite-manager.ts, dřív než vznikne SpriteManager.
describe('SpriteManager přes sprite-manager.ts', () => {
  it('metody sprajtů scény jsou zapsané už při načtení modulu, bez SpriteManageru', () => {
    expect(SpriteManager).toBeTypeOf('function');
    expect(Object.prototype.hasOwnProperty.call(Scene.prototype, 'pickSprite')).toBe(true);
  });

  it('scéna nebere SpriteManager přímo z Babylonu', () => {
    const dir = join(__dirname, '..');
    const direct = readdirSync(dir)
      .filter((f) => f.endsWith('.ts') && f !== 'sprite-manager.ts')
      .filter((f) =>
        readFileSync(join(dir, f), 'utf8').includes("'@babylonjs/core/Sprites/spriteManager'"),
      );
    expect(direct).toEqual([]);
  });
});
