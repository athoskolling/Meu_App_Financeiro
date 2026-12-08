import { expect, it } from 'vitest';
import { URL_TESTE } from './banco';

// Impede o "verde por skip": no CI (CI=true) o Postgres de serviço é obrigatório.
it('no CI, DATABASE_URL_TEST está definida (os testes de integração não podem ficar skip)', () => {
  if (process.env.CI === 'true' && process.env.INTEGRACAO_OBRIGATORIA === 'true') {
    expect(
      URL_TESTE,
      'o CI precisa de Postgres de serviço e DATABASE_URL_TEST (issue #138)',
    ).toBeTruthy();
  }
});
