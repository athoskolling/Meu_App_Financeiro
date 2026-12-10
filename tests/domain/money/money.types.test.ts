import { describe, expectTypeOf, it } from 'vitest';
import type { Cents } from '../../../src/domain/money';

describe('tipo Cents', () => {
  // Teste só de tipo: o `typecheck` é que reprova se number virar Cents. Em execução não há asserção.
  it('um number comum não é aceito como Cents (verificado pelo typecheck)', () => {
    expectTypeOf<number>().not.toExtend<Cents>();
  });
});
