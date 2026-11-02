import { useCallback, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Kicker, Muted, SecondaryButton } from '../src/ui/Nocturne';
import { color, space, type } from '../src/theme/nocturne';
import { coachingApi, queryApi } from '../src/services';
import { loadTrainingHistory, type HistoryView } from '../src/training/trainingHistory';
import type { WorkoutReview } from '../src/coaching/types';
import { HistoryByModality } from '../src/training/HistoryByModality';

/**
 * Histórico de treinos — onde o corredor confere que o registro feito na rua
 * realmente chegou, e o que dá lastro à avaliação de sobrecarga.
 */
export default function HistoryScreen() {
  const router = useRouter();
  // `sessionLost` nunca chega ao estado: leva ao login em vez de virar tela.
  const [view, setView] = useState<Exclude<HistoryView, { status: 'sessionLost' }> | null>(null);
  const [reviews, setReviews] = useState<Record<string, WorkoutReview>>({});

  useFocusEffect(
    useCallback(() => {
      let active = true;

      loadTrainingHistory(queryApi).then((loaded) => {
        if (!active) return;
        if (loaded.status === 'sessionLost') return router.replace('/login');
        setView(loaded);
        if (loaded.status === 'loaded') {
          void Promise.all(loaded.items.map(async (item) => {
            const result = await coachingApi.workoutReviewByExecution(item.id);
            return result.status === 'ok' ? [item.id, result.data] as const : null;
          })).then((entries) => {
            if (!active) return;
            const found: Record<string, WorkoutReview> = {};
            for (const entry of entries) if (entry !== null) found[entry[0]] = entry[1];
            setReviews(found);
          });
        }
      });

      return () => {
        active = false;
      };
    }, [router]),
  );

  if (view === null) {
    return (
      <View style={s.center}>
        <ActivityIndicator color={color.accent} />
      </View>
    );
  }

  if (view.status === 'empty') {
    return (
      <View style={s.message}>
        <Kicker>Histórico</Kicker>
        <Text style={s.messageTitle}>Nada registrado ainda</Text>
        <Muted>Seus treinos aparecem aqui depois de registrados.</Muted>
        <SecondaryButton label="Importar corridas Garmin" onPress={() => router.push('/garmin-import')} />
      </View>
    );
  }

  // Deliberadamente diferente de "nada registrado": dizer que o histórico está
  // vazio para quem registrou o faria duvidar dos próprios registros.
  if (view.status === 'unavailable') {
    return (
      <Message title="Não foi possível carregar">
        Seu histórico está no servidor e a consulta não chegou lá agora. Tente de novo quando a
        conexão voltar — nenhum registro foi perdido.
      </Message>
    );
  }

  return (
    <HistoryByModality
      items={view.items}
      reviews={reviews}
      onOpen={(id) => router.push({ pathname: '/workout/[id]', params: { id } })}
      onImportGarmin={() => router.push('/garmin-import')}
    />
  );
}

function Message({ title, children }: { title: string; children: string }) {
  return (
    <View style={s.message}>
      <Kicker>Histórico</Kicker>
      <Text style={s.messageTitle}>{title}</Text>
      <Muted>{children}</Muted>
    </View>
  );
}

const s = StyleSheet.create({
  center: { flex: 1, backgroundColor: color.bg, alignItems: 'center', justifyContent: 'center' },
  message: {
    flex: 1,
    backgroundColor: color.bg,
    paddingHorizontal: space[8],
    paddingTop: space[8] * 2,
  },
  messageTitle: {
    color: color.text,
    fontSize: type.title,
    marginTop: space[3],
    marginBottom: space[3],
  },
});
