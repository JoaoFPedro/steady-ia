import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { HistoryStates } from '../HistoryStates';

/** STORY-030 — estados do histórico que não exibem abas (regra 7). */

async function render(view: React.ComponentProps<typeof HistoryStates>['view']) {
  const props = { view, reviews: {}, onOpen: jest.fn(), onImportGarmin: jest.fn() };
  let renderer: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(<HistoryStates {...props} />);
  });
  const tabs = () => renderer.root.findAll((n) => n.props.accessibilityRole === 'tab');
  const content = () => JSON.stringify(renderer.toJSON());
  return { renderer: renderer!, props, tabs, content };
}

describe('estados do histórico sem abas — STORY-030', () => {
  it('Histórico inteiro vazio', async () => {
    const { renderer, props, tabs, content } = await render({ status: 'empty' });

    expect(content()).toContain('Nada registrado ainda');
    const importButton = renderer.root.findAll((n) => n.props.label === 'Importar corridas Garmin'
      && typeof n.props.onPress === 'function')[0];
    await act(async () => { importButton.props.onPress(); });
    expect(props.onImportGarmin).toHaveBeenCalledTimes(1);
    expect(tabs()).toHaveLength(0);
  });

  it('Falha ao carregar', async () => {
    const { tabs, content } = await render({ status: 'unavailable' });

    expect(content()).toContain('Não foi possível carregar');
    expect(content()).not.toContain('Nada registrado ainda');
    expect(tabs()).toHaveLength(0);
  });

  it('histórico carregado mostra as abas', async () => {
    const { tabs } = await render({
      status: 'loaded',
      items: [{ id: 'r1', kind: 'running', kicker: 'Corrida', title: '8 km · 45 min', date: '31 de outubro' }],
    });

    expect(tabs().length).toBeGreaterThan(0);
  });
});
