import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { HistoryByModality } from '../HistoryByModality';
import type { HistoryItem } from '../trainingHistory';
import type { WorkoutReview } from '../../coaching/types';

/** STORY-030 — cenários da tela do histórico em abas. */

const run: HistoryItem = { id: 'r1', kind: 'running', kicker: 'Corrida', title: '8 km · 45 min', date: '31 de outubro' };
const strength: HistoryItem = { id: 's1', kind: 'strength', kicker: 'Musculação', title: 'Perna · 40 min', date: '30 de outubro' };

async function render(items: HistoryItem[], extra: Partial<React.ComponentProps<typeof HistoryByModality>> = {}) {
  const props = { items, reviews: {}, onOpen: jest.fn(), onImportGarmin: jest.fn(), ...extra };
  let renderer: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(<HistoryByModality {...props} />);
  });
  const content = () => JSON.stringify(renderer.toJSON());
  const select = async (label: string) => {
    const tab = renderer.root.findAll((n) => n.props.accessibilityRole === 'tab' && n.props.accessibilityLabel === label
      && typeof n.props.onPress === 'function')[0];
    await act(async () => { tab.props.onPress(); });
  };
  return { renderer: renderer!, props, content, select };
}

const pressables = (renderer: TestRenderer.ReactTestRenderer, prefix: string) =>
  renderer.root.findAll((n) => typeof n.props.accessibilityLabel === 'string'
    && n.props.accessibilityLabel.startsWith(prefix) && typeof n.props.onPress === 'function');

describe('histórico em abas — STORY-030', () => {
  afterEach(() => jest.restoreAllMocks());

  it('Separar treinos por modalidade', async () => {
    const { content, select } = await render([run, strength, { ...run, id: 'r2', date: '29 de outubro' }]);

    await select('Corrida');
    expect(content()).toContain('31 de outubro');
    expect(content()).toContain('29 de outubro');
    expect(content()).not.toContain('Perna · 40 min');

    await select('Musculação');
    expect(content()).toContain('Perna · 40 min');
    expect(content()).not.toContain('8 km · 45 min');
  });

  it('Abrir na modalidade do treino mais recente', async () => {
    const { content } = await render([strength, run]);

    expect(content()).toContain('Perna · 40 min');
    expect(content()).not.toContain('8 km · 45 min');
  });

  it('Item continua levando ao detalhe', async () => {
    const { renderer, props } = await render([run]);

    await act(async () => { pressables(renderer, 'Ver detalhes: Corrida')[0].props.onPress(); });

    expect(props.onOpen).toHaveBeenCalledWith('r1');
  });

  it('Modalidade sem treinos', async () => {
    const { content, select } = await render([run]);

    await select('Musculação');

    expect(content()).toContain('Nenhum treino de musculação registrado');
    expect(content()).not.toContain('Nada registrado ainda');
  });

  it('Importação Garmin com a aba Corrida vazia', async () => {
    const { renderer, content, props, select } = await render([strength]);

    await select('Corrida');

    expect(content()).toContain('Nenhuma corrida registrada');
    const importButton = renderer.root.findAll((n) => n.props.label === 'Importar corridas Garmin')[0];
    await act(async () => { importButton.props.onPress(); });
    expect(props.onImportGarmin).toHaveBeenCalledTimes(1);
  });

  it('Botão de importação só na aba Corrida', async () => {
    const { content, select } = await render([run, strength]);

    expect(content()).toContain('Importar corridas Garmin');
    await select('Musculação');
    expect(content()).not.toContain('Importar corridas Garmin');
  });

  it('Revisão preservada ao trocar de aba', async () => {
    const review = { understoodAt: null } as unknown as WorkoutReview;
    jest.spyOn(require('../../coaching/workoutReviewView'), 'workoutReviewView').mockReturnValue({
      title: 'Treino dentro do previsto', action: null, explanation: null, explanationUnavailable: false, coherence: '',
    });
    const { content, select } = await render([strength, run], { reviews: { s1: review } });

    await select('Corrida');
    await select('Musculação');

    expect(content()).toContain('Treino dentro do previsto');
  });

  it('Aba mantida ao voltar do detalhe', async () => {
    const { renderer, props, content, select } = await render([run, strength]);
    await select('Corrida');

    const newer: HistoryItem = { ...strength, id: 's2', title: 'Costas · 30 min', date: '1 de novembro' };
    await act(async () => { renderer.update(<HistoryByModality {...props} items={[newer, run, strength]} />); });

    expect(content()).toContain('8 km · 45 min');
    expect(content()).not.toContain('Costas · 30 min');
  });
});
