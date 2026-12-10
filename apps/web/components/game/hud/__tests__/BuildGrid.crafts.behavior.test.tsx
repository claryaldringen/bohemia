// @vitest-environment jsdom
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { BUILD_ITEMS, type BuildItem } from '@/lib/build-items';
import { BuildGrid } from '../BuildGrid';

// Rozcestník Řemesla (Martin 10. 12. 2026: „sjednoť všechny stavby řemeslníků pod jednu ikonku,
// už je jich moc“): klik na řemeslo pošle rozcestník a řemeslo, první tlačítko druhů dílny vrátí
// do Řemesel, první tlačítko Řemesel rozcestník zavře.

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const OPTIONS: Partial<Record<BuildItem['kind'], null>> = Object.fromEntries(
  BUILD_ITEMS.map((item) => [item.kind, null]),
);

async function clickIn(
  group: BuildItem['kind'],
  label: string,
): Promise<ReturnType<typeof vi.fn<(kind: BuildItem['kind'], variant?: string) => void>>> {
  const onBuild = vi.fn<(kind: BuildItem['kind'], variant?: string) => void>();
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  await act(async () =>
    root.render(
      <BuildGrid
        options={OPTIONS}
        active={null}
        disabled={false}
        group={group}
        onBuild={onBuild}
      />,
    ),
  );
  const button = host.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
  expect(button).not.toBeNull();
  await act(async () => button!.click());
  await act(async () => root.unmount());
  host.remove();
  return onBuild;
}

describe('BuildGrid – rozcestník Řemesla', () => {
  it('řemeslo v Řemeslech pošle rozcestník a řemeslo (jako jeho zkratka)', async () => {
    expect((await clickIn('craft-hub', 'Kovář')).mock.calls).toEqual([['craft-hub', 'smith']]);
  });

  it('první tlačítko Řemesel rozcestník zavře', async () => {
    expect((await clickIn('craft-hub', 'Řemesla')).mock.calls).toEqual([['craft-hub']]);
  });

  it('první tlačítko druhů dílny (řemeslo samo) vrátí do Řemesel', async () => {
    expect((await clickIn('smith', 'Kovář')).mock.calls).toEqual([['craft-hub']]);
  });
});
