import { lerValor, montarModelo } from "../helpers/barra-modelo.mjs";

/**
 * Barra de ações na parte de baixo da tela, no estilo de Baldur's Gate 3.
 *
 * É uma das opções do ajuste "atalhosToken"; a outra é o painel flutuante de
 * quick-actions.mjs. O conteúdo vem pronto de barra-modelo.mjs: aqui só se
 * desenha e se redesenha.
 */

const ID = "odrite-barra-acoes";

const ajuste = (chave) => game.settings.get("odrite", chave);
const texto = (chave, dados) =>
  dados ? game.i18n.format(`ODRITE.Barra.${chave}`, dados) : game.i18n.localize(`ODRITE.Barra.${chave}`);

let barra = null;
let abaAtiva = "combate";
let temporizador = null;
// Atualização que chegou enquanto alguém digitava num medidor.
let pendente = false;
const rolagens = {};

/* ---------------------------------------- */
/*  Montagem dos elementos                  */
/* ---------------------------------------- */

function el(tag, classe, props = {}, filhos = []) {
  const no = document.createElement(tag);
  if (classe) no.className = classe;
  for (const [chave, valor] of Object.entries(props)) {
    if (chave === "dataset") Object.assign(no.dataset, valor);
    else if (chave.startsWith("on")) no.addEventListener(chave.slice(2), valor);
    else if (chave in no) no[chave] = valor;
    else no.setAttribute(chave, valor);
  }
  no.append(...filhos.filter(Boolean));
  return no;
}

const botao = (classe, nome, aoClicar, filhos, props = {}) =>
  el("button", classe, { type: "button", ariaLabel: nome, onclick: aoClicar, ...props }, filhos);

/** Monta a dica pelo DOM para que nome e descrição de item cheguem escapados. */
function dicaHtml({ nome, sub, linhas = [], motivo, dica }) {
  return el("div", "", {}, [
    el("strong", "", { textContent: nome }),
    sub && el("em", "", { textContent: sub }),
    ...linhas.filter(Boolean).map((linha) => el("p", "", { textContent: linha })),
    motivo && el("p", "ob-motivo", { textContent: motivo }),
    dica && !motivo && el("small", "", { textContent: dica })
  ]).innerHTML;
}

const comDica = (dados) => ({ tooltipHtml: dicaHtml(dados), tooltipClass: "ob-dica" });

async function executar(acao) {
  try {
    await acao();
  } catch (erro) {
    console.error("Lendas de Odrite | Barra de ações:", erro);
    ui.notifications.error(texto("Erro"));
  }
}

function elementoBotao(dados) {
  const { nome, img, icone, numero, legenda, selo, extras = [] } = dados;
  const rosto = numero !== undefined
    ? el("span", "ob-numero", { textContent: numero })
    : img
      ? el("img", "", { src: img, alt: "", draggable: false })
      : el("i", `fa-solid ${icone}`);

  const classes = ["ob-botao"];
  if (dados.motivo) classes.push("ob-impedido");
  if (dados.guardado || dados.passiva || dados.vazia) classes.push("ob-apagado");
  if (dados.ativa) classes.push("ob-em-efeito");
  if (dados.urgente) classes.push("ob-urgente");
  if (legenda) classes.push("ob-com-legenda");

  return el("div", "ob-casa", {}, [
    botao(classes.join(" "), nome, () => dados.acao && executar(dados.acao), [
      rosto,
      img && icone && el("i", `ob-sobre fa-solid ${icone}`),
      legenda && el("span", "ob-legenda", { textContent: legenda }),
      selo && el("span", "ob-selo", { textContent: selo })
    ], {
      dataset: comDica(dados),
      oncontextmenu: (evento) => {
        evento.preventDefault();
        dados.abrir?.();
      }
    }),
    extras.length && el("div", "ob-extras", {}, extras.map((extra) =>
      botao("", extra.nome, () => executar(extra.acao), [
        extra.icone ? el("i", `fa-solid ${extra.icone}`) : extra.rotulo
      ], { dataset: { tooltipText: extra.nome } })))
  ]);
}

/** Medidor que vira campo de texto ao clicar: aceita "-4", "+2" ou o total. */
function medidor({ classe, rotulo, valor, max, gomos = 0, dica, gravar }) {
  const cheio = max ? Math.min(1, valor / max) : 0;
  const no = botao(`ob-medidor ${classe}`, `${rotulo}: ${valor} / ${max}`, editar, [
    gomos
      ? el("span", "ob-gomos", {}, Array.fromRange(gomos, 1).map((i) =>
          el("span", i > max ? "ob-perdido" : i <= valor ? "ob-cheio" : "")))
      : el("span", "ob-cheio", { style: `width:${cheio * 100}%` }),
    el("span", "ob-rotulo", { textContent: rotulo }),
    el("span", "ob-valor", { textContent: `${valor} / ${max}` })
  ], { dataset: { tooltipText: `${dica ? `${dica}. ` : ""}${texto("Dica.Medidor")}` } });

  function editar() {
    const campo = el("input", "ob-campo", { type: "text", value: valor, ariaLabel: rotulo });
    let fechado = false;
    const fechar = (salvar) => {
      if (fechado) return;
      fechado = true;
      const novo = salvar ? lerValor(campo.value, valor, max) : null;
      campo.replaceWith(no);
      if (novo !== null && novo !== valor) executar(() => gravar(novo));
      if (pendente) redesenhar();
    };
    campo.addEventListener("keydown", (evento) => {
      evento.stopPropagation();
      if (evento.key === "Enter") fechar(true);
      if (evento.key === "Escape") fechar(false);
    });
    campo.addEventListener("blur", () => fechar(true));
    no.replaceWith(campo);
    campo.focus();
    campo.select();
  }

  return no;
}

function elementoRecursos(actor, modelo) {
  const { vitalidade, fadiga, macula } = modelo;
  return el("div", "ob-dados", {}, [
    el("span", "ob-nome", { textContent: modelo.nome, title: modelo.nome }),
    medidor({
      classe: "ob-vitalidade",
      rotulo: game.i18n.localize("ODRITE.Vitalidade"),
      ...vitalidade,
      gravar: (valor) => actor.update({ "system.vitalidade.value": valor })
    }),
    fadiga && medidor({
      classe: `ob-fadiga ob-${fadiga.estagio}`,
      rotulo: game.i18n.localize("ODRITE.Fadiga"),
      valor: fadiga.valor,
      max: fadiga.max,
      gomos: 12,
      dica: fadiga.rotulo,
      gravar: (valor) => actor.update({ "system.fadiga.value": valor })
    }),
    macula && el("div", "ob-macula", {
      dataset: comDica({
        nome: `${game.i18n.localize("ODRITE.Macula.Titulo")}: ${macula.valor} / ${macula.max}`,
        linhas: macula.efeitos
      })
    }, [
      game.i18n.localize("ODRITE.Macula.Titulo"),
      el("span", "ob-macula-pontos", {}, Array.fromRange(macula.max, 1).map((i) =>
        el("span", i <= macula.valor ? "ob-cheio" : "")))
    ])
  ]);
}

function elementoTopo({ manobras, condicoes }) {
  const { max, usadas, marcar, livres } = manobras;
  return el("div", "ob-topo", {}, [
    condicoes.length && el("div", "ob-condicoes", {}, condicoes.map((condicao) =>
      botao("", condicao.nome, () => condicao.abrir?.(), [
        el("img", "", { src: condicao.img, alt: "" }),
        condicao.selo && el("span", "ob-selo", { textContent: condicao.selo })
      ], { dataset: comDica(condicao) }))),
    (max || livres.length) && el("div", "ob-manobras", {}, [
      el("span", "", { textContent: game.i18n.localize("ODRITE.Manobras") }),
      ...Array.fromRange(max, 1).map((indice) => {
        // Gasta da direita para a esquerda, para o que sobra ficar junto.
        const gasta = indice > max - usadas;
        const nome = game.i18n.localize(gasta ? "ODRITE.ManobraGasta" : "ODRITE.ManobraDisponivel");
        const restantes = gasta ? indice : indice - 1;
        return botao(`ob-losango${gasta ? " ob-gasta" : ""}`, nome,
          () => executar(() => marcar(max - restantes)), [],
          { disabled: !marcar, dataset: { tooltipText: nome } });
      }),
      ...livres.flatMap((livre) => Array.fromRange(livre.total, 1).map((indice) =>
        el("span", `ob-losango ob-livre${indice > livre.restantes ? " ob-gasta" : ""}`, {
          dataset: { tooltipText: texto("AcaoLivre", { tipo: livre.nome }) }
        })))
    ])
  ]);
}

function elementoPainel(actor, { abas }) {
  const aba = abas.find((a) => a.id === abaAtiva) ?? abas[0];
  const grade = el("div", "ob-grade", { dataset: { aba: aba.id } }, aba.botoes.map(elementoBotao));

  const chave = `${actor.uuid}.${aba.id}`;
  grade.addEventListener("scroll", () => { rolagens[chave] = grade.scrollTop; });
  requestAnimationFrame(() => { grade.scrollTop = rolagens[chave] ?? 0; });

  return el("div", "ob-painel", {}, [
    el("nav", "ob-abas", {}, abas.map((a) =>
      botao(a === aba ? "ob-aba-ativa" : "", a.rotulo, () => {
        abaAtiva = a.id;
        redesenhar();
      }, [a.rotulo], { ariaPressed: String(a === aba) }))),
    grade
  ]);
}

export function elementoBarra(actor) {
  const modelo = montarModelo(actor);
  const recolhida = ajuste("barraRecolhida");
  const rotuloRecolher = texto(recolhida ? "Expandir" : "Recolher");

  const no = el("section", `odrite ob-barra${recolhida ? " ob-recolhida" : ""}`, {
    id: ID,
    ariaLabel: texto("AcoesDe", { nome: modelo.nome }),
    dataset: { tooltipDirection: "UP" },
    style: `--ob-casa:${ajuste("barraTamanho")}px`
  }, [
    elementoTopo(modelo),
    el("div", "ob-corpo", {}, [
      botao("ob-retrato", texto("AbrirFicha"), () => actor.sheet.render(true),
        [el("img", "", { src: modelo.img, alt: "", draggable: false })],
        { dataset: { tooltipText: texto("AbrirFicha") } }),
      elementoRecursos(actor, modelo),
      modelo.maos.length && el("div", "ob-maos", {}, modelo.maos.map((mao) =>
        el("div", "ob-mao", {}, [elementoBotao(mao), el("span", "", { textContent: mao.rotulo })]))),
      !recolhida && elementoPainel(actor, modelo),
      modelo.naVez && botao("ob-turno", texto("EncerrarTurno"),
        () => executar(() => game.combat.nextTurn()), [
          el("i", "fa-solid fa-hourglass-end"),
          texto("EncerrarTurno")
        ]),
      botao("ob-recolher", rotuloRecolher, () => game.settings.set("odrite", "barraRecolhida", !recolhida),
        [el("i", `fa-solid ${recolhida ? "fa-chevron-up" : "fa-chevron-down"}`)],
        { dataset: { tooltipText: rotuloRecolher } })
    ])
  ]);

  // Clique e rodinha na barra não podem chegar ao mapa.
  for (const tipo of ["pointerdown", "wheel"]) no.addEventListener(tipo, (evento) => evento.stopPropagation());
  return no;
}

/* ---------------------------------------- */
/*  Atualização                             */
/* ---------------------------------------- */

/** O token selecionado manda; sem seleção, vale o personagem do usuário. */
function atorAtual() {
  const selecionados = canvas?.tokens?.controlled ?? [];
  const actor = selecionados.length ? selecionados.at(-1).actor : game.user.character;
  return actor?.isOwner && ["character", "inimigo"].includes(actor.type) ? actor : null;
}

function redesenhar() {
  clearTimeout(temporizador);
  const ligada = ajuste("atalhosToken") === "barra";
  document.body.classList.toggle("ob-sem-macros", ligada && ajuste("barraEsconderMacros"));

  if (barra?.querySelector(".ob-campo")) {
    pendente = true;
    return;
  }
  pendente = false;

  if (game.tooltip?.element && barra?.contains(game.tooltip.element)) game.tooltip.deactivate();
  barra?.remove();
  barra = null;

  const actor = ligada ? atorAtual() : null;
  const base = document.getElementById("ui-bottom");
  if (!actor || !base) return;

  try {
    barra = elementoBarra(actor);
  } catch (erro) {
    console.error(`Lendas de Odrite | Barra de ações de ${actor.name}:`, erro);
    return;
  }
  base.insertBefore(barra, base.querySelector(":scope > #hotbar"));
}

/** Uma ação costuma disparar vários updates seguidos; um desenho só basta. */
export function redesenharBarra() {
  clearTimeout(temporizador);
  temporizador = setTimeout(redesenhar, 50);
}

/** Se o documento alterado pertence ao ator na barra. */
function aparece(documento) {
  const actor = atorAtual();
  if (!actor) return false;
  for (let d = documento; d; d = d.parent) {
    if (d.uuid === actor.uuid || d.actor?.uuid === actor.uuid) return true;
  }
  return false;
}

Hooks.once("init", () => {
  const registrar = (chave, dados) => game.settings.register("odrite", chave, {
    name: `ODRITE.Ajuste.${chave}.Nome`,
    hint: `ODRITE.Ajuste.${chave}.Dica`,
    scope: "client",
    config: true,
    onChange: redesenharBarra,
    ...dados
  });

  registrar("atalhosToken", {
    type: String,
    default: "barra",
    choices: {
      barra: "ODRITE.Ajuste.atalhosToken.barra",
      painel: "ODRITE.Ajuste.atalhosToken.painel",
      nenhum: "ODRITE.Ajuste.atalhosToken.nenhum"
    },
    onChange: () => {
      redesenharBarra();
      Hooks.callAll("odriteAtalhosToken");
    }
  });
  registrar("barraTamanho", {
    type: new foundry.data.fields.NumberField({ required: true, nullable: false, min: 44, max: 72, step: 2, initial: 54 })
  });
  registrar("barraEsconderMacros", { type: Boolean, default: false });
  registrar("barraRecolhida", { type: Boolean, default: false, config: false });
});

Hooks.once("ready", () => {
  for (const hook of [
    "controlToken", "canvasReady", "canvasTearDown", "deleteActor",
    "createCombat", "updateCombat", "deleteCombat", "combatStart",
    "createCombatant", "updateCombatant", "deleteCombatant"
  ]) Hooks.on(hook, redesenharBarra);

  for (const hook of [
    "updateActor", "updateActorDelta", "createItem", "updateItem", "deleteItem"
  ]) Hooks.on(hook, (documento) => { if (aparece(documento)) redesenharBarra(); });

  Hooks.on("updateUser", (usuario) => { if (usuario.isSelf) redesenharBarra(); });
  redesenhar();
});
