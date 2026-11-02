import { splitViews } from '../splitView';

test('mostra o pace por quilômetro e o trecho final proporcional', () => {
  const result = splitViews([
    { distanceMeters: 1000, durationSeconds: 360, available: true, estimated: false },
    { distanceMeters: 400, durationSeconds: 144, available: true, estimated: true },
  ]);
  expect(result.map(x => x.label)).toEqual(['Km 1', 'Trecho final · 0,40 km']);
  expect(result.map(x => x.pace)).toEqual(['6:00 min/km', '6:00 min/km']);
  expect(result[1].estimated).toBe(true);
});

test('não inventa ritmo indisponível', () => {
  const result = splitViews([{ distanceMeters: 1000, durationSeconds: null, available: false, estimated: false }]);
  expect(result[0].pace).toBe('Indisponível');
  expect(result[0].estimated).toBe(false);
});
