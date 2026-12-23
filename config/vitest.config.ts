import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // O arquivo mora em config/ (ADR-0040); os caminhos abaixo partem da raiz do repositório.
  root: fileURLToPath(new URL('..', import.meta.url)),
  test: {
    include: ['tests/**/*.test.{ts,tsx}', 'src/domain/**/*.test.ts'],
    environment: 'node',
  },
});
