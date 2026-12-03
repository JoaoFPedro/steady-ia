/** @type {import('jest').Config} */
module.exports = {
  preset: 'jest-expo',
  testMatch: ['**/__tests__/**/*.test.ts?(x)'],
  // `support/` guarda dublês compartilhados, não suítes.
  testPathIgnorePatterns: ['/node_modules/', '/__tests__/support/'],
  collectCoverageFrom: ['src/**/*.{ts,tsx}', '!src/**/__tests__/**'],
  // O primeiro render de cada suíte carrega RN + Nocturne a frio (~9 s no WSL);
  // o padrão de 5 s derrubava sempre o primeiro `it` de telas.
  testTimeout: 15000,
};
