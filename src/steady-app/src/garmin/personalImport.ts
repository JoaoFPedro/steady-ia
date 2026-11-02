import type { TokenSource } from '../auth/googleSession';

export type GarminActivity = {
  garminActivityId: string;
  startTimeLocal: string;
  distanceKm: number | null;
  durationSeconds: number | null;
  averagePaceMinPerKm: number | null;
  averageHeartRate: number | null;
};
export type GarminImport = { version: 1; activities: GarminActivity[] };
type Result = { status: 'ok'; imported: number; existing: number } | { status: 'unauthenticated' } | { status: 'failure' };
type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<{ status: number; json(): Promise<unknown> }>;

export function parseImport(text: string): GarminImport {
  if (text.length > 100_000) throw new Error('Texto muito grande.');
  let data: unknown;
  try { data = JSON.parse(text); } catch { throw new Error('Texto de importação inválido.'); }
  if (!data || typeof data !== 'object') throw new Error('Texto de importação inválido.');
  const input = data as Record<string, unknown>;
  if (input.version !== 1 || !Array.isArray(input.activities) || input.activities.length === 0 || input.activities.length > 100)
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
    return { garminActivityId: item.garminActivityId, startTimeLocal: item.startTimeLocal,
      distanceKm: metric('distanceKm'), durationSeconds: metric('durationSeconds'),
      averagePaceMinPerKm: metric('averagePaceMinPerKm'), averageHeartRate: metric('averageHeartRate') };
  });
  return { version: 1, activities };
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
    return { status: 'ok', imported: body.imported as number, existing: body.existing as number };
  } catch { return { status: 'failure' }; }
}


export function importResultMessage(result: Extract<Result, { status: 'ok' }>): string {
  return `${result.imported} corrida(s) nova(s); ${result.existing} já estavam no histórico.`;
}
