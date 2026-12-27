import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    silent: 'passed-only', // não mostra os console.error/warn esperados dos testes que passam
    // A primeira importação das bibliotecas da AWS é lenta (principalmente no Windows/OneDrive); o padrão de 5 s não basta.
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
