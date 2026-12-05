/**
 * Janela de decisão com tempo contado, usada pela reação a um golpe e pelo
 * segundo ataque com duas armas.
 *
 * Um pedido por vez em cada tela: responder a um pode mudar o que o seguinte
 * oferece, e o prazo de cada um só começa quando a pergunta aparece.
 *
 * @typedef {object} Pedido
 * @property {string} chave Identifica o pedido; repetido, é ignorado.
 * @property {string} icone
 * @property {() => string} titulo
 * @property {() => {pergunta: string, detalhe: string, opcoes: Opcao[]}} montar
 * @property {(segundos: number) => string} prazo Texto abaixo da barra de tempo.
 * @property {*} respostaPadrao Vale quando o tempo acaba.
 * @property {(resposta: *, opcoes: {expirou: boolean}) => Promise<boolean|void>} responder
 *   False recusa a resposta, e a pergunta volta a aparecer.
 * @property {() => boolean} [valido] Conferido na hora de abrir a janela.
 * @property {() => void} [aoDispensar] O pedido perdeu o sentido sem resposta.
 *
 * @typedef {object} Opcao
 * @property {string} icone
 * @property {string} rotulo
 * @property {string} explicacao
 * @property {*} resposta
 * @property {boolean} [discreta] A opção de não fazer nada.
 */

const SEGUNDOS_DE_ALERTA = 5;

const fila = [];
let aberta = null;

function abrirProxima() {
  if (aberta) return;
  const pedido = fila.shift();
  if (!pedido) return;

  if (pedido.valido && !pedido.valido()) {
    pedido.aoDispensar?.();
    return abrirProxima();
  }

  aberta = new JanelaDecisao(pedido, game.settings.get("odrite", "tempoReacao"));
  aberta.render({ force: true }).catch((erro) => {
    console.error("Lendas de Odrite | Janela de decisão:", erro);
    pedido.aoDispensar?.();
    concluir();
  });
}

function concluir() {
  aberta = null;
  abrirProxima();
}

/** @param {Pedido} pedido */
export function enfileirar(pedido) {
  if (aberta?.pedido.chave === pedido.chave || fila.some((p) => p.chave === pedido.chave)) return;
  fila.push(pedido);
  abrirProxima();
}

/**
 * Faz a pergunta e espera a escolha. Dispensada, vale a resposta padrão.
 * @param {Omit<Pedido, "responder"|"aoDispensar">} pedido `chave` é opcional.
 */
export function decidir(pedido) {
  return new Promise((resolver) => enfileirar({
    chave: foundry.utils.randomID(),
    ...pedido,
    responder: async (resposta) => resolver(resposta),
    aoDispensar: () => resolver(pedido.respostaPadrao)
  }));
}

/** Retira um pedido que não faz mais sentido, esteja na fila ou na tela. */
export function dispensar(chave) {
  const posicao = fila.findIndex((p) => p.chave === chave);
  if (posicao >= 0) fila.splice(posicao, 1)[0].aoDispensar?.();
  if (aberta?.pedido.chave === chave) aberta.close();
}

class JanelaDecisao extends foundry.applications.api.ApplicationV2 {
  static DEFAULT_OPTIONS = {
    classes: ["odrite", "janela-reacao"],
    window: { minimizable: false },
    position: { width: 400 }
  };

  #pedido;
  #total;
  #restante;
  #relogio = null;
  #respondida = false;

  constructor(pedido, segundos) {
    super({ id: `odrite-decisao-${pedido.chave}`, window: { icon: `fa-solid ${pedido.icone}` } });
    this.#pedido = pedido;
    this.#total = this.#restante = segundos * 1000;
  }

  get pedido() {
    return this.#pedido;
  }

  /** @override */
  get title() {
    return this.#pedido.titulo();
  }

  /** @override */
  async _renderHTML() {
    const { pergunta, detalhe, opcoes } = this.#pedido.montar();

    const el = (tag, classe, conteudo = "") => {
      const no = document.createElement(tag);
      no.className = classe;
      no.textContent = conteudo;
      return no;
    };

    const corpo = el("div", "reacao-corpo");
    corpo.append(el("p", "reacao-golpe", pergunta), el("p", "reacao-custo", detalhe));

    if (this.#total) {
      const barra = el("div", "reacao-tempo");
      barra.append(el("span", ""));
      corpo.append(barra, el("p", "reacao-prazo"));
    }

    const lista = el("div", "reacao-opcoes");
    for (const opcao of opcoes) {
      const botao = el("button", `reacao-opcao${opcao.discreta ? " reacao-nenhuma" : ""}`);
      botao.type = "button";
      const rotulos = el("span", "reacao-rotulos");
      rotulos.append(el("strong", "", opcao.rotulo), el("small", "", opcao.explicacao));
      botao.append(el("i", `fa-solid ${opcao.icone}`), rotulos);
      botao.addEventListener("click", () => this.#responder(opcao.resposta));
      lista.append(botao);
    }
    corpo.append(lista);
    return corpo;
  }

  /** @override */
  async _renderFrame(options) {
    const moldura = await super._renderFrame(options);
    moldura.querySelector('[data-action="close"]')?.remove();
    return moldura;
  }

  /** Esc fecha todas as janelas do Foundry; esta espera a resposta. @override */
  async close(options = {}) {
    return options.closeKey ? this : super.close(options);
  }

  /** @override */
  _replaceHTML(corpo, conteudo) {
    conteudo.replaceChildren(corpo);
  }

  /** @override */
  async _onFirstRender(context, options) {
    await super._onFirstRender(context, options);

    if (!this.#total) return;
    this.#mostrarTempo();
    let antes = Date.now();
    this.#relogio = setInterval(() => {
      const agora = Date.now();
      // Com o jogo pausado o prazo não corre.
      if (!game.paused) this.#restante -= agora - antes;
      antes = agora;

      if (this.#restante <= 0) this.#responder(this.#pedido.respostaPadrao, true);
      else this.#mostrarTempo();
    }, 100);
  }

  #mostrarTempo() {
    const segundos = Math.ceil(this.#restante / 1000);
    const barra = this.element.querySelector(".reacao-tempo");
    barra.firstElementChild.style.transform = `scaleX(${this.#restante / this.#total})`;
    barra.classList.toggle("reacao-acabando", segundos <= SEGUNDOS_DE_ALERTA);
    this.element.querySelector(".reacao-prazo").textContent =
      game.paused ? game.i18n.localize("ODRITE.Reacao.Pausado") : this.#pedido.prazo(segundos);
  }

  /** Fecha antes de resolver: a resposta pode abrir a janela de dificuldade. */
  async #responder(resposta, expirou = false) {
    if (this.#respondida) return;
    this.#respondida = true;
    clearInterval(this.#relogio);
    let aceita = true;
    try {
      await this.close();
      aceita = await this.#pedido.responder(resposta, { expirou });
    } finally {
      if (aceita === false) fila.unshift(this.#pedido);
      concluir();
    }
  }

  /** @override */
  _onClose(options) {
    super._onClose(options);
    clearInterval(this.#relogio);
    if (this.#respondida) return;
    this.#respondida = true;
    this.#pedido.aoDispensar?.();
    concluir();
  }
}
