import type { ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Kicker, Muted, SecondaryButton } from '../ui/Nocturne';
import { color, space, type } from '../theme/nocturne';
import type { WorkoutReview } from '../coaching/types';
import { HistoryByModality } from './HistoryByModality';
import type { HistoryView } from './trainingHistory';

/**
 * O que o histórico mostra em cada estado da consulta. Só o estado `loaded`
 * tem abas (STORY-030, regra 7); `sessionLost` não chega aqui — vira login.
 * `null` é a consulta em andamento.
 */
export function HistoryStates({
  view,
  reviews,
  onOpen,
  onImportGarmin,
}: {
  view: Exclude<HistoryView, { status: 'sessionLost' }> | null;
  reviews: Record<string, WorkoutReview>;
  onOpen: (id: string) => void;
  onImportGarmin: () => void;
}) {
  if (view === null) {
    return (
      <View style={s.center}>
        <ActivityIndicator color={color.accent} />
      </View>
    );
  }

  if (view.status === 'empty') {
    return (
      <Message title="Nada registrado ainda">
        <Muted>Seus treinos aparecem aqui depois de registrados.</Muted>
        <SecondaryButton label="Importar corridas Garmin" onPress={onImportGarmin} />
      </Message>
    );
  }

  // Deliberadamente diferente de "nada registrado": dizer que o histórico está
  // vazio para quem registrou o faria duvidar dos próprios registros.
  if (view.status === 'unavailable') {
    return (
      <Message title="Não foi possível carregar">
        <Muted>
          Seu histórico está no servidor e a consulta não chegou lá agora. Tente de novo quando a
          conexão voltar — nenhum registro foi perdido.
        </Muted>
      </Message>
    );
  }

  return <HistoryByModality items={view.items} reviews={reviews} onOpen={onOpen} onImportGarmin={onImportGarmin} />;
}

function Message({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={s.message}>
      <Kicker>Histórico</Kicker>
      <Text style={s.messageTitle}>{title}</Text>
      {children}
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
