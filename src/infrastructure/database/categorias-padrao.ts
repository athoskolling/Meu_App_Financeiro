// Categorias padrão (spec 10). Dado puro: raiz e, quando houver, subcategorias.
export interface CategoriaPadrao {
  readonly nome: string;
  readonly filhas: readonly string[];
}

export const CATEGORIAS_PADRAO: readonly CategoriaPadrao[] = [
  { nome: 'Alimentação', filhas: ['Mercado', 'Restaurante', 'Delivery', 'Café', 'Padaria'] },
  {
    nome: 'Transporte',
    filhas: ['Uber', '99', 'Combustível', 'Estacionamento', 'Transporte público'],
  },
  { nome: 'Moradia', filhas: ['Aluguel', 'Condomínio', 'Energia', 'Internet', 'Outros'] },
  { nome: 'Saúde', filhas: [] },
  { nome: 'Educação', filhas: [] },
  { nome: 'Lazer', filhas: [] },
  { nome: 'Compras', filhas: [] },
  { nome: 'Assinaturas', filhas: [] },
  { nome: 'Viagens', filhas: [] },
  { nome: 'Impostos', filhas: [] },
  { nome: 'Investimentos', filhas: [] },
  { nome: 'Renda', filhas: [] },
  { nome: 'Transferências', filhas: [] },
  { nome: 'Outros', filhas: [] },
];
