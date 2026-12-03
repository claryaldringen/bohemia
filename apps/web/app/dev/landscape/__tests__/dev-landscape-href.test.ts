import { describe, expect, it } from 'vitest';
import {
  assetsChange,
  landscapeHref,
  premiumChange,
  type LandscapeSelection,
} from '../dev-landscape-href';

const at = (
  premium: LandscapeSelection['premium'],
  skeleton: LandscapeSelection['skeleton'],
  assets: LandscapeSelection['assets'] = [],
): LandscapeSelection => ({ seed: 7, premium, skeleton, assets });

describe('landscapeHref', () => {
  it('bez změny ponechá výběr', () => {
    expect(landscapeHref(at('confluence', 'straight'))).toBe(
      '/dev/landscape?seed=7&premium=confluence&skeleton=straight',
    );
    expect(landscapeHref(at(undefined, undefined, ['gold', 'clay']))).toBe(
      '/dev/landscape?seed=7&assets=gold,clay',
    );
  });

  it('suchá odebere skeleton (i prémii, která na suchou nepatří)', () => {
    expect(landscapeHref(at(undefined, 'ford'), { skeleton: null })).toBe('/dev/landscape?seed=7');
    expect(landscapeHref(at('meander-spur', 'ford'), { skeleton: undefined })).toBe(
      '/dev/landscape?seed=7',
    );
  });

  it('průměrná odebere premium a kostru ponechá', () => {
    expect(landscapeHref(at('meander-spur', 'ford'), { premium: undefined })).toBe(
      '/dev/landscape?seed=7&skeleton=ford',
    );
  });

  it('typ na nevhodné kostře přepne kostru', () => {
    expect(
      landscapeHref(
        at(undefined, 'source'),
        premiumChange('meander-spur', at(undefined, 'source')),
      ),
    ).toBe('/dev/landscape?seed=7&premium=meander-spur&skeleton=ford');
    expect(
      landscapeHref(at(undefined, 'ford'), premiumChange('mountain-pass', at(undefined, 'ford'))),
    ).toBe('/dev/landscape?seed=7&premium=mountain-pass&skeleton=trail');
  });

  it('kostra, kam typ nepatří, typ zahodí', () => {
    expect(landscapeHref(at('meander-spur', 'ford'), { skeleton: 'trail' })).toBe(
      '/dev/landscape?seed=7&skeleton=trail',
    );
  });

  it('assety jen na průměrné suché mapě – typ i kostra je zahodí, seed je ponechá', () => {
    expect(landscapeHref(at('meander-spur', 'ford'), assetsChange(['quarry']))).toBe(
      '/dev/landscape?seed=7&assets=quarry',
    );
    const gold = at(undefined, undefined, ['gold']);
    expect(landscapeHref(gold, { seed: 8 })).toBe('/dev/landscape?seed=8&assets=gold');
    expect(landscapeHref(gold, premiumChange('confluence', gold))).toBe(
      '/dev/landscape?seed=7&premium=confluence&skeleton=straight',
    );
    expect(landscapeHref(gold, { skeleton: 'trail' })).toBe('/dev/landscape?seed=7&skeleton=trail');
    expect(landscapeHref(gold, { assets: null })).toBe('/dev/landscape?seed=7');
  });
});
