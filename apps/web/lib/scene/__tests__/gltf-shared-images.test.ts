import { GLTFLoader } from '@babylonjs/loaders/glTF/2.0/glTFLoader';
import type { ISampler } from '@babylonjs/loaders/glTF/2.0/glTFLoaderInterfaces';
import { describe, expect, it } from 'vitest';
import { gltfSamplingMode, gltfWrapMode, sharedImageUrl } from '../gltf-shared-images';

// Loader Babylonu převádí sampler glTF soukromými funkcemi – rozšíření sdílených obrázků je
// opakuje a musí dávat totéž, jinak by sdílená textura vypadala jinak než vložená v GLB.
const babylon = GLTFLoader as unknown as {
  _GetTextureSamplingMode(context: string, sampler: ISampler): number;
  _GetTextureWrapMode(context: string, mode: number | undefined): number;
};

describe('sdílené obrázky modelů', () => {
  it('vzorkování a opakování textury jako loader glTF Babylonu', () => {
    for (const magFilter of [undefined, 9728, 9729])
      for (const minFilter of [undefined, 9728, 9729, 9984, 9985, 9986, 9987]) {
        const sampler = { index: 0, magFilter, minFilter } as ISampler;
        expect(gltfSamplingMode(sampler)).toBe(babylon._GetTextureSamplingMode('', sampler));
      }
    expect(gltfSamplingMode(undefined)).toBe(babylon._GetTextureSamplingMode('', {} as ISampler));
    for (const mode of [undefined, 33071, 33648, 10497])
      expect(gltfWrapMode(mode)).toBe(babylon._GetTextureWrapMode('', mode));
  });

  it('obrázek sdílený modely z různých složek má jednu adresu – jeden klíč mezipaměti textur', () => {
    const base = 'http://localhost:3010/game';
    const uri = '../shared/atlas-97d69e38bf76.jpg';
    const crafts = sharedImageUrl('/models/crafts/', uri, base);
    expect(crafts).toBe('http://localhost:3010/models/shared/atlas-97d69e38bf76.jpg');
    expect(sharedImageUrl('/models/dwellings/', uri, base)).toBe(crafts);
  });
});
