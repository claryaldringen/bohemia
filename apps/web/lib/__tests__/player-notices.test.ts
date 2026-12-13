import { describe, expect, it, vi } from 'vitest';
import type { PlayerNotice } from '@bohemia/game';
import {
  accusativeOf,
  dativeOf,
  alarmNoticeVillage,
  mergeNoticeLines,
  noticeOpener,
  noticePanel,
  isVillageNone,
  wantsPlayerNotices,
  playerNoticeLine,
} from '../player-notices';

const notice = (over: Partial<PlayerNotice> = {}): PlayerNotice => ({
  id: 5,
  playerId: 'p1',
  kind: 'invite-accepted',
  payload: { name: 'Ctibor' },
  gameDay: 10,
  createdAt: new Date('2026-11-05T10:00:00Z'),
  readAt: null,
  ...over,
});

describe('playerNoticeLine', () => {
  it('složí český text a záporné id (nesráží se s vesnickými)', () => {
    const line = playerNoticeLine(notice());
    expect(line).toMatchObject({ id: -5, kind: 'invite-accepted', tone: 'info' });
    expect(line.text).toBe('Ctibor přijal pozvánku – je tvým vazalem.');
    expect(line.text).not.toContain('—');
  });

  it('svolání: posel pána řekne, kolik mužů a kam (groups.md – 12h); starší bez počtu', () => {
    const open = (payload: Record<string, unknown>): string =>
      playerNoticeLine(notice({ kind: 'summons-open', payload })).text;
    expect(open({ name: 'Bořivoj', men: 3, targetName: 'Lhota' })).toBe(
      'Bořivoj svolává 3 muže do vsi Lhota.',
    );
    expect(open({ name: 'Bořivoj', men: 5, targetName: 'Lhota' })).toBe(
      'Bořivoj svolává 5 mužů do vsi Lhota.',
    );
    expect(open({ name: 'Bořivoj' })).toBe('Bořivoj svolává.');
    // maximum (12j)
    expect(open({ name: 'Bořivoj', men: 2, max: true, targetName: 'Lhota' })).toBe(
      'Bořivoj svolává všechny muže do vsi Lhota.',
    );
    // do roku 1350 jezdci (12l)
    expect(open({ name: 'Bořivoj', men: 1, riders: true, targetName: 'Lhota' })).toBe(
      'Bořivoj svolává 1 jezdce do vsi Lhota.',
    );
    expect(open({ name: 'Bořivoj', men: 5, riders: true, targetName: 'Lhota' })).toBe(
      'Bořivoj svolává 5 jezdců do vsi Lhota.',
    );
    expect(open({ name: 'Bořivoj', men: 2, max: true, riders: true, targetName: 'Lhota' })).toBe(
      'Bořivoj svolává všechny jezdce do vsi Lhota.',
    );
  });

  it('svolání: vazal muže poslal, nebo je vede sám (groups.md – 12)', () => {
    const sent = (payload: Record<string, unknown>): string =>
      playerNoticeLine(notice({ kind: 'summons-sent', payload })).text;
    expect(sent({ name: 'Ctibor', men: 2 })).toBe('Ctibor poslal 2 muže.');
    expect(sent({ name: 'Ctibor', men: 2, lead: true })).toBe('Ctibor vede 2 muže.');
    // do roku 1350 jezdci s doprovodem (12l); bez jezdců jen muži
    expect(sent({ name: 'Ctibor', men: 2, escort: 5, riders: true })).toBe(
      'Ctibor poslal 2 jezdce s 5 muži.',
    );
    expect(sent({ name: 'Ctibor', men: 1, escort: 1, riders: true, lead: true })).toBe(
      'Ctibor vede 1 jezdce s 1 mužem.',
    );
    expect(sent({ name: 'Ctibor', men: 3, riders: true })).toBe('Ctibor poslal 3 jezdce.');
    expect(sent({ name: 'Ctibor', men: 0, escort: 1, riders: true })).toBe('Ctibor poslal 1 muže.');
    expect(
      playerNoticeLine(
        notice({
          kind: 'summons-steward',
          payload: { name: 'Bořivoj', men: 2, escort: 6, riders: true },
        }),
      ).text,
    ).toBe('Správce za tebe poslal 2 jezdce s 6 muži na svolání – Bořivoj.');
  });

  it('bez jména použije náhradní oslovení', () => {
    expect(playerNoticeLine(notice({ kind: 'invitee-played', payload: {} })).text).toBe(
      'Pozvaný se rozehrál.',
    );
  });

  it('nástupnictví hráče: jména zemřelého a nového muže, jinak náhradní text', () => {
    expect(
      playerNoticeLine(
        notice({ kind: 'player-succession', payload: { deadName: 'Bořivoj', newName: 'Ctibor' } }),
      ).text,
    ).toBe('Bořivoj zemřel. Hraješ za Ctibora.');
    expect(playerNoticeLine(notice({ kind: 'player-succession', payload: {} })).text).toBe(
      'Tvůj muž zemřel. Hraješ za dalšího muže rodu.',
    );
  });

  it('4. pád jmen rodu', () => {
    expect(['Ctibor', 'Vojta', 'Zdeněk', 'Dobeš', 'Hostivít'].map(accusativeOf)).toEqual([
      'Ctibora',
      'Vojtu',
      'Zdeňka',
      'Dobeše',
      'Hostivíta',
    ]);
  });

  it('opověď války a konec ochrany mají text a míří na panel války', () => {
    const declared = notice({ kind: 'war-declared', payload: { name: 'Bořivoj' } });
    expect(playerNoticeLine(declared).text).toBe('Bořivoj opověděl válku.');
    expect(noticePanel('war-declared')).toBe('war');
    const faith = notice({ kind: 'christianity-known', payload: { year: 700 } });
    expect(playerNoticeLine(faith).text).toBe('Rod se dozvěděl o novém Bohu.');
    expect(noticePanel('christianity-known')).toBeNull();
    const ending = notice({ kind: 'protection-ending', payload: {} });
    expect(playerNoticeLine(ending).text).toBe('Ochrana končí za 1 den.');
    const back = notice({ kind: 'campaign-returned', payload: { reason: 'supplies' } });
    expect(playerNoticeLine(back).text).toBe('Vojsko se vrátilo – došlo jídlo.');
    // vojvoda napadené vsi se vzdal (war.md – Hráč ve vsi a mimo ni)
    const yielded = notice({ kind: 'campaign-returned', payload: { reason: 'yielded' } });
    expect(playerNoticeLine(yielded).text).toBe('Vojsko se vrátilo i se zajatým vojvodou.');
    expect(noticePanel('campaign-returned')).toBe('war');
    const apart = notice({ kind: 'campaign-disbanded', payload: { campaignId: 'c1' } });
    expect(playerNoticeLine(apart).text).toBe('Výprava se rozpadla.');
    expect(noticePanel('campaign-disbanded')).toBe('war');
  });

  it('ves se vzdala (starší záznam – Začít znovu obránce do 12. 12.) – jméno vsi, panel války', () => {
    const payload = { villageId: 'v1', name: 'Lhota', campaignId: 'c1' };
    const yielded = notice({ kind: 'village-surrendered', payload });
    expect(playerNoticeLine(yielded).text).toBe('Lhota se vzdala a připadla ti.');
    const nameless = notice({ kind: 'village-surrendered', payload: {} });
    expect(playerNoticeLine(nameless).text).toBe('Ves se vzdala a připadla ti.');
    expect(noticePanel('village-surrendered')).toBe('war');
  });

  it('návrat vojvody z výjezdu – jméno vojvody, panel zatím žádný', () => {
    const back = notice({
      kind: 'journey-returned',
      payload: { journeyId: 'j1', leader: 'Bořivoj' },
    });
    expect(playerNoticeLine(back).text).toBe('Bořivoj se vrátil.');
    expect(
      playerNoticeLine(
        notice({ kind: 'journey-returned', payload: { leader: 'Dobrava', female: true } }),
      ).text,
    ).toBe('Dobrava se vrátila.');
    expect(
      playerNoticeLine(notice({ kind: 'journey-returned', payload: { leader: '' } })).text,
    ).toBe('Výprava se vrátila.');
    expect(playerNoticeLine(notice({ kind: 'journey-returned', payload: {} })).text).toBe(
      'Výprava se vrátila.',
    );
    expect(noticePanel('journey-returned')).toBeNull();
  });

  it('návrat z nájezdu – kdo, odkud, kolik lidí, ztráty a kořist', () => {
    const text = (payload: Record<string, unknown>): string =>
      playerNoticeLine(notice({ kind: 'journey-returned', payload })).text;
    expect(
      text({
        journeyId: 'j1',
        leader: 'Krok',
        sent: 8,
        back: 6,
        fallen: 2,
        errands: [{ kind: 'raid', name: 'Lhota' }],
        loot: {
          grainKg: 120,
          legumesKg: 0,
          meatKg: 0,
          cheeseKg: 0,
          livestock: { sheep: 0, goat: 0, pig: 0, cow: 3 },
        },
        days: 4,
      }),
    ).toBe(
      'Krok se vrátil z nájezdu na Lhotu – 6 z 8 lidí, 2 padli. Přinesli 120 kg obilí a 3 krávy. Cesta trvala 4 dny.',
    );
  });

  it('návrat z trhu – koupené zboží; sama žena', () => {
    expect(
      playerNoticeLine(
        notice({
          kind: 'journey-returned',
          payload: {
            leader: 'Vlastimila',
            female: true,
            sent: 1,
            back: 1,
            errands: [{ kind: 'trade' }],
            loot: {
              grainKg: 0,
              legumesKg: 0,
              meatKg: 0,
              cheeseKg: 0,
              livestock: { sheep: 0, goat: 0, pig: 0, cow: 0 },
              goods: { twoWheelCarts: 2 },
            },
          },
        }),
      ).text,
    ).toBe('Vlastimila se vrátila z trhu. Přinesla 2 dvoukoláky.');
  });

  it('návrat se zajatci, raněnými a bez záznamu o cestě', () => {
    expect(
      playerNoticeLine(
        notice({
          kind: 'journey-returned',
          payload: { leader: 'Bořivoj', sent: 3, back: 3, wounded: 1, captives: 2 },
        }),
      ).text,
    ).toBe('Bořivoj se vrátil z cesty – 3 lidé, 1 raněn. Vedou 2 zajatce.');
  });

  it('vojsko z tažení – cíl, počty a kořist; starší upozornění beze změny', () => {
    expect(
      playerNoticeLine(
        notice({
          kind: 'campaign-returned',
          payload: {
            reason: 'supplies',
            target: 'Lhota',
            sent: 60,
            back: 52,
            fallen: 8,
            loot: {
              grainKg: 400,
              legumesKg: 0,
              meatKg: 0,
              cheeseKg: 0,
              livestock: { sheep: 6, goat: 0, pig: 0, cow: 0 },
            },
          },
        }),
      ).text,
    ).toBe(
      'Vojsko se vrátilo z tažení na Lhotu – došlo jídlo, 52 z 60 mužů, 8 padlých. Přineslo 400 kg obilí a 6 ovcí.',
    );
    expect(
      playerNoticeLine(notice({ kind: 'campaign-returned', payload: { reason: 'supplies' } })).text,
    ).toBe('Vojsko se vrátilo – došlo jídlo.');
  });

  it('hlídka – důvod zastavení', () => {
    const stop = (reason: string): string =>
      playerNoticeLine(notice({ kind: 'patrol-stopped', payload: { leader: 'Krok', reason } }))
        .text;
    expect(stop('toll')).toBe('Krok neprošel přes hlídku – rod nemá na mýto.');
    expect(stop('blocked')).toBe('Krok neprošel přes hlídku – hlídka tudy nikoho nepustí.');
  });

  it('hlídka nepustila výpravu pěšky – vůdce hloučku, panel zatím žádný', () => {
    const line = (payload: Record<string, unknown>): string =>
      playerNoticeLine(notice({ kind: 'patrol-stopped', payload })).text;
    expect(line({ journeyId: 'j1', leader: 'Bořivoj' })).toBe('Bořivoj neprošel přes hlídku.');
    expect(line({ leader: 'Dobrava', female: true })).toBe('Dobrava neprošla přes hlídku.');
    expect(line({ journeyId: 'j1' })).toBe('Výprava neprošla přes hlídku.');
    expect(noticePanel('patrol-stopped')).toBeNull();
  });

  it('přepadení karavany – ves a místo od ní, varování, panel žádný (news.md – Co hráč vidí)', () => {
    const raid = (payload: Record<string, unknown>): ReturnType<typeof playerNoticeLine> =>
      playerNoticeLine(notice({ kind: 'caravan-raid', payload }));
    const payload = { villageId: 'v-1', name: 'Lipnice', cell: { x: 7, y: 10 }, day: 380 };
    expect(raid({ ...payload, home: { x: 10, y: 10 } })).toMatchObject({
      tone: 'warn',
      text: 'Lipnice: přepadení karavany – 3 mapy na západ.',
    });
    expect(raid({ ...payload, home: { x: 7, y: 10 } }).text).toBe(
      'Lipnice: přepadení karavany – na mapě vsi.',
    );
    // odříznutá ves bez polohy ve světě – bez místa
    expect(raid(payload).text).toBe('Lipnice: přepadení karavany.');
    expect(raid({ cell: { x: 7, y: 10 } }).text).toBe('Přepadení karavany.');
    expect(noticePanel('caravan-raid')).toBeNull();
  });

  it('x, panel války', () => {
    const alert = notice({ kind: 'foreign-army', payload: { villageId: 'v-1', name: 'Kněžice' } });
    expect(playerNoticeLine(alert).text).toBe('Cizí vojsko u vsi Kněžice!');
    expect(noticePanel('foreign-army')).toBe('war');
  });

  it('napadení skupiny výpravy – jméno rodu útočníka, panel války (groups.md – bod 9)', () => {
    const line = (payload: Record<string, unknown>): string =>
      playerNoticeLine(notice({ kind: 'party-attacked', payload })).text;
    expect(line({ villageId: 'v-1', houseId: 'h1', name: 'Ctibor' })).toBe(
      'Ctibor napadl naše lidi!',
    );
    expect(line({ villageId: 'v-1' })).toBe('Jiný rod napadl naše lidi!');
    expect(noticePanel('party-attacked')).toBe('war');
    expect(
      alarmNoticeVillage(notice({ kind: 'party-attacked', payload: { villageId: 'v1' } })),
    ).toBe(null);
  });

  it('varování a útěk do hradiště – texty a panel války (war.md, plán 2026-11-09 – Ú1)', () => {
    const text = (kind: PlayerNotice['kind'], payload: Record<string, unknown>): string =>
      playerNoticeLine(notice({ kind, payload })).text;
    expect(text('army-warned', { name: 'Kněžice' })).toBe(
      'Vesničan spatřil cizí vojsko u vsi Kněžice!',
    );
    expect(text('army-warned', {})).toBe('Vesničan spatřil cizí vojsko!');
    expect(text('refuge-arrived', { name: 'Kněžice', hostName: 'Lhota' })).toBe(
      'Uprchlíci ze vsi Kněžice došli do vsi Lhota.',
    );
    expect(text('refuge-arrived', { name: 'Kněžice' })).toBe(
      'Uprchlíci ze vsi Kněžice došli do hradiště.',
    );
    expect(text('refuge-caught', { name: 'Kněžice' })).toBe(
      'Uprchlíci ze vsi Kněžice byli dostiženi.',
    );
    expect(text('messenger-caught', {})).toBe('Posel byl chycen.');
    for (const kind of [
      'army-warned',
      'refuge-arrived',
      'refuge-caught',
      'messenger-caught',
    ] as const) {
      expect(noticePanel(kind)).toBe('war');
      // klik otevře panel dvorce vsi (Úloha 12 – data pro Úlohu 13)
      expect(alarmNoticeVillage(notice({ kind, payload: { villageId: 'v1' } }))).toBe('v1');
    }
    expect(alarmNoticeVillage(notice({ kind: 'foreign-army', payload: { villageId: 'v1' } }))).toBe(
      null,
    );
  });

  it('klik na varování otevře panel dvorce vsi, jiné upozornění svůj panel (Úloha 13)', () => {
    const village = vi.fn();
    const panel = vi.fn();
    noticeOpener(notice({ kind: 'army-warned', payload: { villageId: 'v7' } }), {
      village,
      panel,
    })?.();
    expect(village).toHaveBeenCalledWith('v7');
    expect(panel).not.toHaveBeenCalled();
    noticeOpener(notice({ kind: 'war-declared', payload: {} }), { village, panel })?.();
    expect(panel).toHaveBeenCalledWith('war');
    expect(village).toHaveBeenCalledTimes(1);
    // varování bez vsi v datech – panel války jako dřív
    noticeOpener(notice({ kind: 'refuge-caught', payload: {} }), { village, panel })?.();
    expect(panel).toHaveBeenLastCalledWith('war');
    expect(noticeOpener(notice({ kind: 'player-succession' }), { village, panel })).toBeUndefined();
  });

  it('pozvánky, jednání, vazalství a spory míří na záložku Vazalové', () => {
    expect(noticePanel('invite-accepted')).toBe('vassals');
    expect(noticePanel('invitee-played')).toBe('vassals');
    expect(noticePanel('negotiation-offer')).toBe('vassals');
    expect(noticePanel('vassalage-renounced')).toBe('vassals');
    expect(noticePanel('complaint-filed')).toBe('vassals');
  });
});

describe('mergeNoticeLines', () => {
  const village = { id: 1, kind: 'full-household', tone: 'info', text: 'Ves' } as const;

  it('slije v pořadí příchodu, bez duplicit, nejvýš max', () => {
    const a = playerNoticeLine(notice({ id: 1 }));
    const b = playerNoticeLine(notice({ id: 2 }));
    const merged = mergeNoticeLines([village], [a, b], 10);
    expect(merged.map((n) => n.id)).toEqual([1, -1, -2]);
    expect(mergeNoticeLines(merged, [a], 10)).toEqual(merged);
    expect(mergeNoticeLines(merged, [], 2).map((n) => n.id)).toEqual([-1, -2]);
  });
});

describe('wantsPlayerNotices', () => {
  it('chce upozornění jen s withNotices: true; playerId ze vstupu se nečte', () => {
    expect(wantsPlayerNotices({ villageId: 'v1', withNotices: true, playerId: 'cizi' })).toBe(true);
    expect(wantsPlayerNotices({ villageId: 'v1', withNotices: 'true' })).toBe(false);
    expect(wantsPlayerNotices({ villageId: 'v1', playerId: 'cizi' })).toBe(false);
    expect(wantsPlayerNotices(null)).toBe(false);
  });
});

describe('obchod skupiny ve vsi', () => {
  it('provedený obchod: co prodala a koupila a mince rodu', () => {
    const line = playerNoticeLine(
      notice({
        kind: 'group-traded',
        payload: {
          journeyId: 'j',
          hostId: 'v2',
          give: { meat: 10 },
          wants: { grain: 120 },
          payCoins: 5,
          receiveCoins: 0,
        },
      }),
    );
    expect(line.text).toBe(
      'Skupina obchodovala – prodala 10 kg masa, koupila 120 kg obilí; rod zaplatil 5 mincí.',
    );
    expect(line.tone).toBe('info');
  });

  it('odmítnutý obchod nese větu důvodu; neznámý důvod = obecná věta', () => {
    const refused = (reason: unknown): string =>
      playerNoticeLine(
        notice({ kind: 'group-trade-refused', payload: { journeyId: 'j', hostId: 'v2', reason } }),
      ).text;
    expect(refused('no-coins')).toBe('Skupina neobchodovala – rod na to nemá mince.');
    expect(refused('no-room')).toBe('Skupina neobchodovala – skupina to neunese.');
    expect(refused(undefined)).toBe('Skupina neobchodovala.');
  });

  it('odvoz vybavení budov skupinou – co odvezla a proč nic', () => {
    const took = playerNoticeLine(
      notice({
        kind: 'group-took',
        payload: { journeyId: 'j', villageId: 'v2', goods: { coins: 12 }, raw: { oreKg: 30 } },
      }),
    );
    expect(took.text).toMatch(/^Skupina odvezla .*12.*, 30 kg rudy\.$/);
    const refused = (reason: unknown): string =>
      playerNoticeLine(
        notice({
          kind: 'group-take-refused',
          payload: { journeyId: 'j', villageId: 'v2', reason },
        }),
      ).text;
    expect(refused('nothing')).toBe('Skupina nic neodvezla – nic takového tu není.');
    expect(refused('no-room')).toBe('Skupina nic neodvezla – skupina to neunese.');
    expect(refused(undefined)).toBe('Skupina nic neodvezla.');
  });
});

describe('isVillageNone', () => {
  it('pozná odpověď hráče bez vsi s upozorněními, ostatní výsledky ne', () => {
    expect(isVillageNone({ noVillage: true, playerNotices: [] })).toBe(true);
    expect(isVillageNone(null)).toBe(false);
    expect(isVillageNone({ unchanged: true })).toBe(false);
    expect(isVillageNone({ error: 'x' })).toBe(false);
  });
});

describe('slib míru a žádost o pomoc – texty ve hře', () => {
  const line = (kind: PlayerNotice['kind'], payload: Record<string, unknown>): string =>
    playerNoticeLine(notice({ kind, payload })).text;

  it('porušený slib míru řekne, kdo koho napadl, a otevře panel s otázkou', () => {
    expect(line('pledge-broken', { attackerName: 'Bořivoj', defenderName: 'Ctibor' })).toBe(
      'Bořivoj napadl Ctibora, tvého vazala. Porušil slib míru.',
    );
    expect(noticePanel('pledge-broken')).toBe('levy');
  });

  it('žádost o pomoc a odtržení jsou lidskou řečí, bez interních termínů', () => {
    expect(line('help-asked', { name: 'Ctibor', targetName: 'Lhota' })).toBe(
      'Ctibor prosí o pomoc ve vsi Lhota.',
    );
    expect(
      line('help-asked', { name: 'Ctibor', targetName: 'Lhota', attackerName: 'Bořivoj' }),
    ).toBe('Ctibor prosí o pomoc proti Bořivojovi.');
    expect(line('breakaway', { name: 'Svatoslav' })).toBe(
      'Vojvoda Svatoslav se odtrhl a založil vlastní rod.',
    );
    expect(
      line('pledge-decided', {
        lordName: 'Boleslav',
        attackerName: 'Bořivoj',
        defenderName: 'Ctibor',
        verdict: 'none',
      }),
    ).not.toContain('—');
    expect(dativeOf('Bořivoj')).toBe('Bořivojovi');
    expect(dativeOf('Vojta')).toBe('Vojtovi');
  });
});
