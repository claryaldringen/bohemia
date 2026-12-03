import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { SelectionDetails } from '@/lib/selection-details';
import { SelectionPanel } from '../SelectionPanel';

// Panel prvku prémiové krajiny (premium-landscapes.md – Co hráč vidí; vzor rudiště): portrét
// typu nebo assetu, krátký název, ikony „hned“ a „později“ – slova jen v popiscích.

const render = (details: SelectionDetails): string =>
  renderToStaticMarkup(
    <SelectionPanel details={details} onCancelConstruction={() => Promise.resolve()} />,
  );

describe('panel prvku prémiové krajiny', () => {
  it('prvek assetu: portrét assetu, krátký název, „hned“ i „později“ aktivní', () => {
    const html = render({ kind: 'premium-site', source: { asset: 'iron-ore' }, site: 'iron-ore' });
    expect(html).toContain('data-kind="premium-site"');
    expect(html).toContain('/icons/premium/iron-ore.png');
    expect(html).toContain('Bohatá ruda');
    expect(html).toMatch(/data-testid="premium-now" data-active="true"/);
    expect(html).toMatch(/data-testid="premium-later" data-active="true"/);
    // dlouhé texty jen v popiscích ikon
    expect(html).toContain('Hned: Kovář potřebuje méně rudy – levnější nástroje');
    expect(html).toContain('Později: Prodej železa a nástrojů');
  });

  it('asset bez účinku hned má „hned“ zašedlé', () => {
    const html = render({ kind: 'premium-site', source: { asset: 'gold' }, site: 'deposit' });
    expect(html).toContain('/icons/premium/gold.png');
    expect(html).toMatch(/data-testid="premium-now" tabindex="0"><img[^>]*opacity-25 grayscale/);
    expect(html).toMatch(/data-testid="premium-later" data-active="true"/);
  });

  it('prvek typu mapy: portrét typu', () => {
    const html = render({
      kind: 'premium-site',
      source: { type: 'mountain-pass' },
      site: 'pass',
    });
    expect(html).toContain('/icons/premium/mountain-pass.png');
    expect(html).toContain('Horský průsmyk');
  });
});
