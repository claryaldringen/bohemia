import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import type { Nullable } from '@babylonjs/core/types';
import type { GLTFLoader } from '@babylonjs/loaders/glTF/2.0/glTFLoader';
import type { IGLTFLoaderExtension } from '@babylonjs/loaders/glTF/2.0/glTFLoaderExtension';
import {
  registerGLTFExtension,
  registeredGLTFExtensions,
} from '@babylonjs/loaders/glTF/2.0/glTFLoaderExtensionRegistry';
import type { ISampler, ITexture } from '@babylonjs/loaders/glTF/2.0/glTFLoaderInterfaces';

// Sdílené obrázky modelů (tools/glb-shared-images.mjs): atlas, který používá víc GLB, leží jednou
// v public/models/shared/ a GLB na něj odkazují `uri` (`../shared/atlas-<otisk>.jpg`).
//
// Loader glTF Babylonu by obrázek s `uri` stáhl pro každý GLB zvlášť a texturu by si v mezipaměti
// enginu klíčoval podle složky GLB (`data:/models/crafts/../shared/…`) – atlas sdílený obydlím
// a dílnou by byl na GPU dvakrát a `..` v `uri` loader bez vlastní úpravy adres odmítne. Proto
// tohle rozšíření loaderu: textura z obrázku s `uri` vznikne přímo z jeho úplné adresy. Engine
// pak texturu se stejnou adresou a stejným nastavením najde ve své mezipaměti (počítá odkazy) –
// obrázek se stáhne a nahraje na GPU jednou, každý model má vlastní obal `Texture` a uvolnění
// jednoho modelu (`dispose`) sníží jen počet odkazů; GPU texturu uvolní až poslední z nich.
// Obrázky vložené v GLB (bufferView, data:) jdou dál cestou loaderu beze změny.

const NAME = 'bohemia_shared_images';

// glTF filtry a opakování (číselné hodnoty WebGL ze specifikace glTF 2.0)
const NEAREST = 9728;
const LINEAR = 9729;
const NEAREST_MIPMAP_NEAREST = 9984;
const LINEAR_MIPMAP_NEAREST = 9985;
const NEAREST_MIPMAP_LINEAR = 9986;
const LINEAR_MIPMAP_LINEAR = 9987;
const CLAMP_TO_EDGE = 33071;
const MIRRORED_REPEAT = 33648;

/** Vzorkování textury podle sampleru glTF – stejně jako loader Babylonu (`_GetTextureSamplingMode`). */
export function gltfSamplingMode(sampler: ISampler | undefined): number {
  const mag = sampler?.magFilter ?? LINEAR;
  const min = sampler?.minFilter ?? LINEAR_MIPMAP_LINEAR;
  if (mag === LINEAR) {
    switch (min) {
      case NEAREST:
        return Texture.LINEAR_NEAREST;
      case LINEAR:
        return Texture.LINEAR_LINEAR;
      case NEAREST_MIPMAP_NEAREST:
        return Texture.LINEAR_NEAREST_MIPNEAREST;
      case LINEAR_MIPMAP_NEAREST:
        return Texture.LINEAR_LINEAR_MIPNEAREST;
      case NEAREST_MIPMAP_LINEAR:
        return Texture.LINEAR_NEAREST_MIPLINEAR;
      default:
        return Texture.LINEAR_LINEAR_MIPLINEAR;
    }
  }
  switch (min) {
    case NEAREST:
      return Texture.NEAREST_NEAREST;
    case LINEAR:
      return Texture.NEAREST_LINEAR;
    case LINEAR_MIPMAP_NEAREST:
      return Texture.NEAREST_LINEAR_MIPNEAREST;
    case NEAREST_MIPMAP_LINEAR:
      return Texture.NEAREST_NEAREST_MIPLINEAR;
    case LINEAR_MIPMAP_LINEAR:
      return Texture.NEAREST_LINEAR_MIPLINEAR;
    default:
      return Texture.NEAREST_NEAREST_MIPNEAREST;
  }
}

/** Opakování textury podle glTF (výchozí REPEAT) – jako loader Babylonu. */
export function gltfWrapMode(mode: number | undefined): number {
  if (mode === CLAMP_TO_EDGE) return Texture.CLAMP_ADDRESSMODE;
  if (mode === MIRRORED_REPEAT) return Texture.MIRROR_ADDRESSMODE;
  return Texture.WRAP_ADDRESSMODE;
}

/**
 * Úplná adresa obrázku s `uri` relativní ke GLB – klíč mezipaměti textur enginu, stejný pro
 * všechny GLB, které obrázek sdílejí (`/models/crafts/../shared/x.jpg` = `/models/shared/x.jpg`).
 */
export function sharedImageUrl(rootUrl: string, uri: string, base: string): string {
  return new URL(rootUrl + uri, base).href;
}

class SharedImagesExtension implements IGLTFLoaderExtension {
  readonly name = NAME;
  enabled = true;

  constructor(private readonly loader: GLTFLoader) {}

  dispose(): void {}

  _loadTextureAsync(
    context: string,
    texture: ITexture,
    assign: (babylonTexture: BaseTexture) => void,
  ): Nullable<Promise<BaseTexture>> {
    const gltf = this.loader.gltf;
    const image = texture.source === undefined ? undefined : gltf.images?.[texture.source];
    const uri = image?.uri;
    // vložené obrázky a textury s rozšířením (basisu, webp…) zpracuje loader sám
    if (!image || !uri || uri.startsWith('data:') || texture.extensions) return null;

    const sampler = texture.sampler === undefined ? undefined : gltf.samplers?.[texture.sampler];
    const minFilter = sampler?.minFilter ?? LINEAR_MIPMAP_LINEAR;
    const scene = this.loader.babylonScene;
    const container = this.loader._assetContainer;
    const url = sharedImageUrl(this.loader.rootUrl ?? '', uri, document.baseURI);
    let loaded!: () => void;
    let failed!: (error: Error) => void;
    const ready = new Promise<void>((resolve, reject) => {
      loaded = resolve;
      failed = reject;
    });
    // jako loader: textura patří kontejneru GLB, do scény ji přidá až addAllToScene
    const babylonTexture = scene._executeWithBlockedEntityCollection(
      !!container,
      () =>
        new Texture(url, scene, {
          noMipmap: minFilter === NEAREST || minFilter === LINEAR,
          invertY: false,
          samplingMode: gltfSamplingMode(sampler),
          useSRGBBuffer: !texture._textureInfo.nonColorData && this.loader.parent.useSRGBBuffers,
          mimeType: image.mimeType,
          onLoad: () => loaded(),
          onError: (message, exception) =>
            failed(
              new Error(
                `${context}: ${exception instanceof Error ? exception.message : (message ?? `obrázek ${uri} se nenačetl`)}`,
              ),
            ),
        }),
    );
    babylonTexture._parentContainer = container;
    babylonTexture.wrapU = gltfWrapMode(sampler?.wrapS);
    babylonTexture.wrapV = gltfWrapMode(sampler?.wrapT);
    if (this.loader.parent.useGltfTextureNames) babylonTexture.name = image.name || uri;
    assign(babylonTexture);
    return ready.then(() => babylonTexture);
  }
}

/** Zaregistruje rozšíření loaderu (jednou – pro každé další načtení GLB už platí). */
export function registerSharedImages(): void {
  if (registeredGLTFExtensions.has(NAME)) return;
  registerGLTFExtension(NAME, false, (loader) => new SharedImagesExtension(loader));
}
