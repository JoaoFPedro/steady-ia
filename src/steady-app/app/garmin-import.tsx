import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { API_BASE_URL, googleSession } from '../src/services';
import { importGarminRuns, importResultMessage, parseImport, type GarminImport } from '../src/garmin/personalImport';
import { color, radius, space, textAlpha, type } from '../src/theme/nocturne';
import { Kicker, Muted, PrimaryButton, SecondaryButton } from '../src/ui/Nocturne';

export default function GarminImportScreen() {
  const router = useRouter();
  const [text, setText] = useState('');
  const [account, setAccount] = useState<string | null>(null);
  const [prepared, setPrepared] = useState<GarminImport | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { void googleSession.currentAccount().then(user => setAccount(user?.email ?? null)); }, []);

  function review() {
    try { setPrepared(parseImport(text)); setMessage(null); }
    catch (error) { setPrepared(null); setMessage(error instanceof Error ? error.message : 'Dados inválidos.'); }
  }

  async function confirm() {
    if (!prepared || !account || busy) return;
    setBusy(true);
    const current = await googleSession.currentAccount();
    if (current?.email !== account) {
      setBusy(false); setPrepared(null); setAccount(current?.email ?? null);
      setMessage('A conta mudou. Confira os dados novamente antes de importar.');
      return;
    }
    const result = await importGarminRuns(API_BASE_URL, googleSession, fetch, prepared);
    setBusy(false);
    if (result.status === 'unauthenticated') { setMessage('Sua sessão expirou. Entre novamente antes de importar.'); return; }
    if (result.status === 'failure') { setMessage('Não foi possível confirmar a importação. Tente novamente; as corridas já gravadas não serão duplicadas.'); return; }
    setText(''); setPrepared(null);
    setMessage(importResultMessage(result));
  }

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
      <Kicker accent>Garmin Connect</Kicker>
      <Text style={s.title}>Importar corridas</Text>
      <Muted>Cole os dados gerados pela consulta pessoal no seu computador. Eles contêm informações dos seus treinos.</Muted>
      <Text style={s.label}>Conta Steady: {account ?? 'sessão indisponível'}</Text>
      <TextInput accessibilityLabel="Dados de importação Garmin" multiline value={text}
        onChangeText={value => { setText(value); setPrepared(null); setMessage(null); }}
        placeholder="Cole aqui os dados de importação" placeholderTextColor={textAlpha.faint}
        autoCapitalize="none" autoCorrect={false} style={s.input} />
      {message !== null && <Text style={s.label}>{message}</Text>}
      {prepared === null ? <PrimaryButton label="Conferir corridas" onPress={review} disabled={!text || busy} /> : (
        <View>
          <Text style={s.label}>{prepared.activities.length} corrida(s) para importar na conta {account ?? 'indisponível'}.</Text>
          <PrimaryButton label={busy ? 'Importando…' : 'Confirmar importação'} onPress={confirm} disabled={!account || busy} />
        </View>
      )}
      <SecondaryButton label="Voltar ao histórico" onPress={() => router.back()} disabled={busy} />
    </ScrollView>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.bg },
  content: { padding: space[8], gap: space[4] },
  title: { color: color.text, fontSize: type.title },
  label: { color: color.text, fontSize: type.body },
  input: { color: color.text, backgroundColor: color.surface, borderWidth: 1, borderColor: textAlpha.rule,
    borderRadius: radius.md, minHeight: 150, padding: space[4], textAlignVertical: 'top' },
});
