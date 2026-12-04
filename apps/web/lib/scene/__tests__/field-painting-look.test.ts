import { describe, expect, it } from 'vitest';
import { fillLook } from '../field-painting';

describe('fillLook – výplň čtverce náhledu', () => {
  it('ostatní stavby: zakázaný červeně, neprošlé žlutě, varování oranžově, jinak zeleně', () => {
    expect(fillLook({ blocked: true, ok: true, warned: false })).toBe('bad');
    expect(fillLook({ blocked: false, ok: false, warned: false })).toBe('draw');
    expect(fillLook({ blocked: false, ok: true, warned: true })).toBe('warn');
    expect(fillLook({ blocked: false, ok: true, warned: false })).toBe('ok');
  });

  it('vinice: svah ke slunci zeleně, ostatní žlutě, neprůchodný červeně (Martin 3. 12. 2026)', () => {
    expect(fillLook({ blocked: false, ok: true, warned: false, sun: true })).toBe('ok');
    expect(fillLook({ blocked: false, ok: true, warned: false, sun: false })).toBe('draw');
    expect(fillLook({ blocked: true, ok: false, warned: false, sun: false })).toBe('bad');
  });

  it('vinice: výplň podle úrody má přednost před oranžovou výstrahou záboru pole', () => {
    expect(fillLook({ blocked: false, ok: true, warned: true, sun: true })).toBe('ok');
    expect(fillLook({ blocked: false, ok: true, warned: true, sun: false })).toBe('draw');
  });

  it('vinice: neprojde z jiného důvodu – výplň zůstane podle úrody', () => {
    expect(fillLook({ blocked: false, ok: false, warned: false, sun: true })).toBe('ok');
  });
});
