import React from 'react';
import { StyleSheet } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';
import { Tabs } from '../Tabs';

/** STORY-030 — cenário "Abas anunciadas ao leitor de tela". */
describe('abas — STORY-030', () => {
  const options = [
    { value: 'strength' as const, label: 'Musculação' },
    { value: 'running' as const, label: 'Corrida' },
  ];

  it('Abas anunciadas ao leitor de tela, com seleção e área de toque de 44 pt', async () => {
    const onChange = jest.fn();
    let renderer: TestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = TestRenderer.create(<Tabs options={options} value="running" onChange={onChange} />);
    });

    const tabs = renderer!.root.findAll(
      (node) => node.props.accessibilityRole === 'tab' && typeof node.props.onPress === 'function',
    );
    expect(tabs.map((t) => [t.props.accessibilityLabel, t.props.accessibilityState.selected])).toEqual([
      ['Musculação', false],
      ['Corrida', true],
    ]);
    for (const tab of tabs) {
      const style = StyleSheet.flatten(
        typeof tab.props.style === 'function' ? tab.props.style({ pressed: false }) : tab.props.style,
      );
      expect(style.minHeight).toBeGreaterThanOrEqual(44);
    }
    expect(renderer!.root.findAll((node) => node.props.accessibilityRole === 'tablist').length).toBeGreaterThan(0);

    await act(async () => { tabs[0].props.onPress(); });
    expect(onChange).toHaveBeenCalledWith('strength');
    await act(async () => { renderer!.unmount(); });
  });
});
