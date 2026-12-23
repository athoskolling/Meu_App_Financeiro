// DOM mínimo para o react-dom/client montar e atualizar um formulário sem jsdom (não há DOM nas
// dependências). Só o que o React usa aqui. Como no navegador, o campo que o usuário alterou
// (`value`, `selected`) deixa de seguir o valor padrão até o elemento ser criado de novo.
export class NoFalso {
  childNodes: NoFalso[] = [];
  parentNode: NoFalso | null = null;
  style = {};
  attributes = new Map<string, string>();
  namespaceURI = 'http://www.w3.org/1999/xhtml';
  private digitado: string | undefined;
  private padrao = '';
  private texto = '';
  type = '';
  name = '';
  selected = false;
  defaultSelected = false;

  constructor(
    public nodeName: string,
    public nodeType: number,
    public ownerDocument: unknown,
  ) {}

  get tagName() {
    return this.nodeName;
  }
  get value(): string {
    return this.digitado ?? this.attributes.get('value') ?? this.padrao;
  }
  set value(v: string) {
    this.digitado = v;
  }
  get defaultValue(): string {
    return this.padrao;
  }
  set defaultValue(v: string) {
    this.padrao = v;
  }
  get options(): NoFalso[] {
    return this.childNodes.filter((n) => n.nodeName === 'OPTION');
  }
  get firstChild(): NoFalso | null {
    return this.childNodes[0] ?? null;
  }
  get textContent(): string {
    return this.texto + this.childNodes.map((n) => n.textContent).join('');
  }
  set textContent(v: string) {
    this.childNodes = [];
    this.texto = v;
  }
  set nodeValue(v: string) {
    this.texto = v;
  }
  setAttribute(nome: string, valor: string) {
    this.attributes.set(nome, String(valor));
  }
  getAttribute(nome: string) {
    return this.attributes.get(nome) ?? null;
  }
  removeAttribute(nome: string) {
    this.attributes.delete(nome);
  }
  appendChild(filho: NoFalso) {
    this.insertBefore(filho, null);
  }
  insertBefore(filho: NoFalso, antes: NoFalso | null) {
    filho.parentNode?.removeChild(filho);
    const i = antes ? this.childNodes.indexOf(antes) : this.childNodes.length;
    this.childNodes.splice(i, 0, filho);
    filho.parentNode = this;
  }
  removeChild(filho: NoFalso) {
    this.childNodes.splice(this.childNodes.indexOf(filho), 1);
    filho.parentNode = null;
  }
  addEventListener() {}
  removeEventListener() {}

  /** Primeiro descendente com o `id`. */
  porId(id: string): NoFalso | undefined {
    if (this.getAttribute('id') === id) return this;
    for (const filho of this.childNodes) {
      const achado = filho.porId(id);
      if (achado) return achado;
    }
    return undefined;
  }
}

/** Cria o documento falso e o nó raiz onde o React monta. */
export function criarDomFalso() {
  const documento = {
    nodeType: 9,
    activeElement: null,
    addEventListener() {},
    removeEventListener() {},
    createElement: (tag: string): NoFalso => new NoFalso(tag.toUpperCase(), 1, documento),
    createTextNode: (texto: string): NoFalso => {
      const no = new NoFalso('#text', 3, documento);
      no.textContent = texto;
      return no;
    },
  };
  const janela = { document: documento, HTMLIFrameElement: class {} };
  return { documento, janela, raiz: documento.createElement('div') };
}
