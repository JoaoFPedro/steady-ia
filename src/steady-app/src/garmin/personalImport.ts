import type { TokenSource } from '../auth/googleSession';

export type GarminSplit = { distanceMeters: number; durationSeconds: number | null; available: boolean; estimated: boolean };
export type SplitStatus = 'available' | 'insufficient' | 'invalid' | 'download_failed';

export type GarminActivity = {
  garminActivityId: string;
  startTimeLocal: string;
  distanceKm: number | null;
  durationSeconds: number | null;
  averagePaceMinPerKm: number | null;
  averageHeartRate: number | null;
  splitStatus?: SplitStatus;
  splits?: GarminSplit[];
};
export type GarminImport = { version: 1 | 2; activities: GarminActivity[] };
type Result = { status: 'ok'; imported: number; existing: number; enriched?: number; conflicts?: number; unavailable?: number; failures?: number } | { status: 'unauthenticated' } | { status: 'failure' };
type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<{ status: number; json(): Promise<unknown> }>;

export function parseImport(text: string): GarminImport {
  if (text.length > 100_000) throw new Error('Texto muito grande.');
  let data: unknown;
  try { data = JSON.parse(text); } catch { throw new Error('Texto de importação inválido.'); }
  if (!data || typeof data !== 'object') throw new Error('Texto de importação inválido.');
  const input = data as Record<string, unknown>;
  if ((input.version !== 1 && input.version !== 2) || !Array.isArray(input.activities) || input.activities.length === 0 || input.activities.length > 100)
    throw new Error('Informe entre 1 e 100 corridas.');
  const activities = input.activities.map((entry: unknown) => {
    if (!entry || typeof entry !== 'object') throw new Error('Corrida inválida.');
    const item = entry as Record<string, unknown>;
    if (typeof item.garminActivityId !== 'string' || !item.garminActivityId.trim() || item.garminActivityId.length > 128 ||
        typeof item.startTimeLocal !== 'string' || !/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}$/.test(item.startTimeLocal))
      throw new Error('Corrida inválida.');
    const metric = (name: string): number | null => {
      const value = item[name];
      if (value === null || value === undefined) return null;
      if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) throw new Error('Métrica inválida.');
      return value;
    };
    const base: GarminActivity = { garminActivityId: item.garminActivityId, startTimeLocal: item.startTimeLocal,
      distanceKm: metric('distanceKm'), durationSeconds: metric('durationSeconds'),
      averagePaceMinPerKm: metric('averagePaceMinPerKm'), averageHeartRate: metric('averageHeartRate') };
    if (input.version === 1) return base;
    if (typeof item.splitStatus !== 'string' || !['available', 'insufficient', 'invalid', 'download_failed'].includes(item.splitStatus) ||
        !Array.isArray(item.splits) || item.splits.length > 1000) throw new Error('Parciais inválidos.');
    const splits: GarminSplit[] = item.splits.map((value: unknown, index: number) => {
      if (!value || typeof value !== 'object') throw new Error('Parcial inválido.');
      const split = value as Record<string, unknown>;
      const distance = split.distanceMeters;
      const duration = split.durationSeconds;
      if (typeof distance !== 'number' || !Number.isFinite(distance) || distance <= 0 || distance > 1000 ||
          (index < (item.splits as unknown[]).length - 1 && distance !== 1000) ||
          typeof split.available !== 'boolean' || typeof split.estimated !== 'boolean' ||
          (split.available ? typeof duration !== 'number' || !Number.isFinite(duration) || duration <= 0 : duration !== null))
        throw new Error('Parcial inválido.');
      return { distanceMeters: distance, durationSeconds: duration as number | null, available: split.available, estimated: split.estimated };
    });
    if ((item.splitStatus === 'available' && !splits.some(split => split.available)) ||
        (item.splitStatus === 'insufficient' && splits.some(split => split.available)) ||
        (['invalid', 'download_failed'].includes(item.splitStatus) && splits.length)) throw new Error('Parciais inválidos.');
    return { ...base, splitStatus: item.splitStatus as SplitStatus, splits };
  });
  return { version: input.version as 1 | 2, activities };
}

export async function importGarminRuns(baseUrl: string, session: TokenSource, send: FetchLike, input: GarminImport): Promise<Result> {
  try {
    let token = await session.currentToken() ?? await session.refresh();
    if (!token) return { status: 'unauthenticated' };
    const request = (value: string) => send(`${baseUrl}/api/garmin-personal-imports`, {
      method: 'POST', headers: { Authorization: `Bearer ${value}`, 'Content-Type': 'application/json' }, body: JSON.stringify(input),
    });
    let response = await request(token);
    if (response.status === 401) {
      token = await session.refresh();
      if (!token) return { status: 'unauthenticated' };
      response = await request(token);
    }
    if (response.status === 401) return { status: 'unauthenticated' };
    if (response.status !== 200) return { status: 'failure' };
    const body = await response.json() as Record<string, unknown>;
    if (!Number.isInteger(body.imported) || !Number.isInteger(body.existing)) return { status: 'failure' };
    const result: Result = { status: 'ok', imported: body.imported as number, existing: body.existing as number };
    if (input.version === 2 && Number.isInteger(body.enriched) && Number.isInteger(body.conflicts) && Number.isInteger(body.unavailable) && Number.isInteger(body.failures)) {
      return { ...result, enriched: body.enriched as number, conflicts: body.conflicts as number, unavailable: body.unavailable as number, failures: body.failures as number };
    }
    return result;
  } catch { return { status: 'failure' }; }
}


export function importResultMessage(result: Extract<Result, { status: 'ok' }>): string {
  const lines = [`${result.imported} corrida(s) nova(s); ${result.existing} já estavam no histórico.`];
  if (result.enriched !== undefined) {
    lines.push(`Parciais adicionados a ${result.enriched} corridas.`);
    if (result.unavailable) lines.push(`${result.unavailable} sem dados suficientes para parciais.`);
    if (result.failures) lines.push(`${result.failures} com erro ao obter o arquivo.`);
    if (result.conflicts) lines.push(`${result.conflicts} com parciais diferentes dos já salvos.`);
    if (result.enriched === 0 && !result.unavailable && !result.failures && !result.conflicts)
      lines.push('Os parciais enviados já estavam salvos.');
  }
  return lines.join(' ');
}
