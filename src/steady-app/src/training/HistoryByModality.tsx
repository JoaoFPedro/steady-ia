import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Card, Kicker, Muted, SecondaryButton } from '../ui/Nocturne';
import { Tabs } from '../ui/Tabs';
import { color, space, textAlpha, type } from '../theme/nocturne';
import type { WorkoutReview } from '../coaching/types';
import { workoutReviewView } from '../coaching/workoutReviewView';
import { historyTabs, type HistoryItem, type HistoryTab } from './trainingHistory';

const TAB_OPTIONS: { value: HistoryTab; label: string }[] = [
  { value: 'strength', label: 'Musculação' },
  { value: 'running', label: 'Corrida' },
];

// Diferente de "Nada registrado ainda": a modalidade está vazia, o histórico não.
const EMPTY_TAB: Record<HistoryTab, string> = {
  strength: 'Nenhum treino de musculação registrado',
  running: 'Nenhuma corrida registrada',
};

/**
 * Histórico carregado, separado em abas por modalidade (STORY-030).
 * Trocar de aba só filtra o que já veio da API — não consulta de novo.
 */
export function HistoryByModality({
  items,
  reviews,
  onOpen,
  onImportGarmin,
}: {
  items: HistoryItem[];
  reviews: Record<string, WorkoutReview>;
  onOpen: (id: string) => void;
  onImportGarmin: () => void;
}) {
  const tabs = historyTabs(items);
  const [tab, setTab] = useState<HistoryTab>(tabs.initialTab);
  const visible = tabs[tab];

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content}>
      <Tabs options={TAB_OPTIONS} value={tab} onChange={setTab} />
      {tab === 'running' && (
        <View style={s.import}>
          <SecondaryButton label="Importar corridas Garmin" onPress={onImportGarmin} />
        </View>
      )}
      {visible.length === 0 && <Muted>{EMPTY_TAB[tab]}</Muted>}
      {visible.map((item) => (
        <Pressable
          key={item.id}
          accessibilityRole="button"
          accessibilityLabel={`Ver detalhes: ${item.kicker}, ${item.title}, ${item.date}`}
          onPress={() => onOpen(item.id)}
        >
          <Card style={s.item}>
            <Kicker accent>{item.kicker}</Kicker>
            <Text style={s.itemTitle}>{item.title}</Text>
            <Text style={s.itemDate}>{item.date}</Text>
            {reviews[item.id] !== undefined && <HistoryReview review={reviews[item.id]} />}
          </Card>
        </Pressable>
      ))}
    </ScrollView>
  );
}

function HistoryReview({ review }: { review: WorkoutReview }) {
  const view = workoutReviewView(review);
  return (
    <View style={s.review}>
      <Text style={s.reviewTitle}>{view.title}</Text>
      {view.action !== null && <Text style={s.reviewAction}>{view.action}</Text>}
      {view.explanation !== null && <Muted>{view.explanation}</Muted>}
      {view.explanationUnavailable && <Muted>Explicação indisponível; comparação e recomendação preservadas.</Muted>}
      <Text style={s.itemDate}>{review.understoodAt === null ? 'Leitura ainda não confirmada' : 'Leitura confirmada'}</Text>
      <Text style={s.itemDate}>{view.coherence}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.bg },
  content: { paddingHorizontal: space[8], paddingTop: space[6], paddingBottom: space[8] * 2 },
  import: { marginBottom: space[4] },
  item: { marginBottom: space[4] },
  itemTitle: { color: color.text, fontSize: type.cardTitle, marginTop: space[2] },
  itemDate: { color: textAlpha.faint, fontSize: type.label, marginTop: space[1] },
  review: { borderTopWidth: 1, borderTopColor: textAlpha.rule, marginTop: space[4], paddingTop: space[4] },
  reviewTitle: { color: color.text, fontSize: type.body },
  reviewAction: { color: color.accentRamp[300], fontSize: type.meta, marginTop: space[2] },
});
