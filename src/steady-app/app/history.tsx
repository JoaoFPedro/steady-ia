import { useCallback, useState } from 'react';
import { useFocusEffect, useRouter } from 'expo-router';
import { coachingApi, queryApi } from '../src/services';
import { loadTrainingHistory, type HistoryView } from '../src/training/trainingHistory';
import type { WorkoutReview } from '../src/coaching/types';
import { HistoryStates } from '../src/training/HistoryStates';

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

  return (
    <HistoryStates
      view={view}
      reviews={reviews}
      onOpen={(id) => router.push({ pathname: '/workout/[id]', params: { id } })}
      onImportGarmin={() => router.push('/garmin-import')}
    />
  );
}
