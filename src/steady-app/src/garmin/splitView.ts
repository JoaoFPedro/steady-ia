import type { GarminSplit } from './personalImport';

export type SplitView = { label: string; pace: string; estimated: boolean };

export function splitViews(splits: GarminSplit[]): SplitView[] {
  const paces = splits.map(split => split.available && split.durationSeconds !== null && split.distanceMeters > 0
    ? split.durationSeconds * 1000 / split.distanceMeters : null);
  return splits.map((split, index) => {
    const value = paces[index];
    const rounded = value === null || !Number.isFinite(value) ? null : Math.round(value);
    const label = split.distanceMeters === 1000 ? `Km ${index + 1}`
      : `Trecho final · ${(split.distanceMeters / 1000).toFixed(2).replace('.', ',')} km`;
    return { label, pace: rounded === null ? 'Indisponível' : `${Math.floor(rounded / 60)}:${String(rounded % 60).padStart(2, '0')} min/km`,
      estimated: split.estimated && rounded !== null };
  });
}
