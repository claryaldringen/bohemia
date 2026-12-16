import { describe, expect, it } from 'vitest';
import {
  EVENTS_PATH,
  SERVER_BUILD_ID,
  eventsUrl,
  formatServerEvent,
  parseEventScope,
  warKeyOfSettlement,
  type EventScope,
} from '../protocol';

const VILLAGE = '0b6f3c1e-8a5d-4c2b-9f1e-2d3c4b5a6f70';
const CAMPAIGN = '5e2d1c0b-9a8f-4e7d-8c6b-5a4f3e2d1c0b';

function parse(url: string): EventScope | null {
  return parseEventScope(new URL(url, 'http://localhost').searchParams);
}

describe('protokol událostí ze serveru', () => {
  it('eventsUrl → parseEventScope vrátí totéž; bez vsi holá adresa', () => {
    const scopes: EventScope[] = [{ villageId: VILLAGE }, { villageId: null }];
    for (const scope of scopes) expect(parse(eventsUrl(scope))).toEqual(scope);
    expect(eventsUrl(scopes[0]!)).toBe(`/api/events?village=${VILLAGE}`);
    expect(eventsUrl(scopes[1]!)).toBe(EVENTS_PATH);
    // dřívější části rozsahu (tažení, cizí mapa) se přehlédnou jako jiné parametry
    expect(parse(`/api/events?village=${VILLAGE}&campaign=${CAMPAIGN}`)).toEqual(scopes[0]);
    // bez `BOHEMIA_BUILD_ID` (vývoj, testy) id buildu „dev“
    expect(SERVER_BUILD_ID).toBe('dev');
  });

  it('vadné id dá null', () => {
    expect(parse('/api/events?village=../a')).toBeNull();
    expect(parse('/api/events?village=')).toBeNull();
    expect(parse(`/api/events?village=${VILLAGE}x`)).toBeNull();
    // dvojí hodnota není jednoznačná
    expect(parse(`/api/events?village=${VILLAGE}&village=${VILLAGE}`)).toBeNull();
  });

  it('id velkými písmeny sjednotí na malá (databáze vrací malá)', () => {
    expect(parse(`/api/events?village=${VILLAGE.toUpperCase()}`)).toEqual({
      villageId: VILLAGE,
    });
  });

  it('formatServerEvent dá přesně jednu událost SSE', () => {
    expect(formatServerEvent('alarm', { villageId: VILLAGE })).toBe(
      `event: alarm\ndata: {"villageId":"${VILLAGE}"}\n\n`,
    );
    expect(formatServerEvent('sync', { build: SERVER_BUILD_ID })).toBe(
      'event: sync\ndata: {"build":"dev"}\n\n',
    );
  });

  it('klíč války na vlastní mapě', () => {
    expect(warKeyOfSettlement(VILLAGE)).toBe(`settlement:${VILLAGE}`);
  });
});
