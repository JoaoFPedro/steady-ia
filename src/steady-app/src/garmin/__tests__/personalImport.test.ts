import { parseImport, importGarminRuns, importResultMessage } from '../personalImport';
import { loadTrainingHistory } from '../../training/trainingHistory';
import { workoutCard } from '../../home/workoutCard';

const payload = JSON.stringify({ version: 1, activities: [{ garminActivityId: '1', startTimeLocal: '2026-10-25 09:30:42', distanceKm: 5.07, durationSeconds: 1824, averagePaceMinPerKm: 5.996, averageHeartRate: 164 }] });

test('valida e prepara corridas sem enviar antes da confirmação', () => {
  expect(parseImport(payload)).toEqual(JSON.parse(payload));
  expect(() => parseImport('não é JSON')).toThrow();
  expect(() => parseImport(JSON.stringify({ version: 1, activities: Array(101).fill({}) }))).toThrow();
});

test('envia com sessão atual e informa o resultado', async () => {
  const send = jest.fn().mockResolvedValue({ status: 200, json: async () => ({ imported: 1, existing: 0 }) });
  const session = { currentToken: async () => 'token', refresh: async () => null };
  const result = await importGarminRuns('https://steady.test', session, send, parseImport(payload));
  expect(result).toEqual({ status: 'ok', imported: 1, existing: 0 });
  expect(send.mock.calls[0][1].headers.Authorization).toBe('Bearer token');
});

test('não envia quando sessão está ausente', async () => {
  const send = jest.fn();
  const result = await importGarminRuns('https://steady.test', { currentToken: async () => null, refresh: async () => null }, send, parseImport(payload));
  expect(result.status).toBe('unauthenticated');
  expect(send).not.toHaveBeenCalled();
});


test('remove dados não necessários do texto colado', () => {
  const input = JSON.parse(payload);
  input.activities[0].secret = 'não enviar';
  input.activities[0].latitude = -23;
  expect(JSON.stringify(parseImport(JSON.stringify(input)))).not.toContain('secret');
  expect(JSON.stringify(parseImport(JSON.stringify(input)))).not.toContain('latitude');
});

test('mostra Garmin e duração precisa no histórico e detalhe', async () => {
  const run = { id: '1', kind: 'running' as const, date: '2026-10-25', durationMinutes: null,
    distanceKm: 5.07, averagePaceMinPerKm: 5.996, perceivedEffort: null, muscleGroup: null,
    intensity: null, workoutType: null, registeredAt: null, source: 'Garmin', durationSeconds: 1824,
    averageHeartRate: 164 };
  const api = { trainingHistory: async () => ({ status: 'ok' as const, data: [run] }) };
  const history = await loadTrainingHistory(api as never);
  expect(history.status === 'loaded' && history.items[0].kicker).toBe('Corrida · Garmin');
  expect(history.status === 'loaded' && history.items[0].title).toContain('30:24');
  expect(workoutCard(run).metrics).toContainEqual({ label: 'Frequência cardíaca média', value: '164 bpm' });
  expect(workoutCard(run).metrics).toContainEqual({ label: 'Duração', value: '30:24 min' });
});

test('sessão expirada é renovada uma vez e 401 persistente encerra envio', async () => {
  const send = jest.fn().mockResolvedValue({ status: 401, json: async () => ({}) });
  const refresh = jest.fn().mockResolvedValue('novo');
  const result = await importGarminRuns('https://steady.test', { currentToken: async () => 'velho', refresh }, send, parseImport(payload));
  expect(result.status).toBe('unauthenticated');
  expect(send).toHaveBeenCalledTimes(2);
  expect(refresh).toHaveBeenCalledTimes(1);
});

test('falha de rede permite nova tentativa do mesmo lote', async () => {
  const send = jest.fn().mockRejectedValueOnce(new Error('rede')).mockResolvedValueOnce({ status: 200, json: async () => ({ imported: 0, existing: 1 }) });
  const session = { currentToken: async () => 'token', refresh: async () => null };
  const input = parseImport(payload);
  expect((await importGarminRuns('https://steady.test', session, send, input)).status).toBe('failure');
  expect(await importGarminRuns('https://steady.test', session, send, input)).toEqual({ status: 'ok', imported: 0, existing: 1 });
});

test('aceita versão 2 e preserva parciais sem GPS', () => {
  const raw = { version: 2, activities: [{ garminActivityId: '1', startTimeLocal: '2026-10-25 09:30:42',
    splitStatus: 'available', splits: [{ distanceMeters: 1000, durationSeconds: 360, available: true, estimated: false, gps: 'segredo' }] }] };
  const result = parseImport(JSON.stringify(raw));
  expect(result.version).toBe(2);
  expect(result.activities[0].splits?.[0].durationSeconds).toBe(360);
  expect(JSON.stringify(result)).not.toContain('gps');
});

test('explica que parciais são acrescentados às corridas já existentes', () => {
  const message = importResultMessage({ status: 'ok', imported: 0, existing: 2, enriched: 2, unavailable: 0, failures: 0, conflicts: 0 });
  expect(message).toContain('2 já estavam no histórico');
  expect(message).toContain('Parciais adicionados a 2 corridas');
});
