/**
 * Transforma um ator na lista de recursos, mãos e botões da barra de ações.
 *
 * Só lê: não mexe na tela nem altera o ator. Cada botão carrega a própria
 * `acao`, que chama as mesmas funções da ficha — nenhuma regra mora aqui.
 */

import { ODRITE } from "../config.mjs";
import {
  alternarMao,
  declararManobra,
  encerrarResguardo,
  estancarSangramento,
  levantarSe,
  libertarSe,
  metrosDaManobra,
  motivoArmaIndisponivel,
  motivoManobraDeclarada,
  motivoSemManobra,
  orcamentoAcoesLivres,
  recarregarArma
} from "./combate.mjs";
import { combatantDoAtor } from "./combatentes.mjs";
import { condicaoNomeada } from "./condicoes.mjs";
import { motivoSemConjurar } from "./conjuracao.mjs";
import { ehConsumivel, usarConsumivel } from "./consumiveis.mjs";
import { MACULA_MAXIMA } from "./macula.mjs";
import { botoesDeMao } from "./maos.mjs";

const loc = (chave) => (chave ? game.i18n.localize(chave) : "");
const texto = (chave, dados) =>
  dados ? game.i18n.format(`ODRITE.Barra.${chave}`, dados) : loc(`ODRITE.Barra.${chave}`);

// As conjurações do compêndio dividem a mesma imagem genérica, então o ícone
// sai do preset de animação, que já diz do que cada uma é feita.
const ICONE_POR_ANIMACAO = {
  fogo: "fa-fire",
  gelo: "fa-snowflake",
  vento: "fa-wind",
  redemoinho: "fa-tornado",
  agua: "fa-droplet",
  raio: "fa-bolt",
  sagrado: "fa-sun",
  maldicao: "fa-skull",
  cura: "fa-heart",
  natureza: "fa-leaf",
  mente: "fa-brain",
  barreira: "fa-shield-halved",
  escuridao: "fa-moon",
  conjurar: "fa-wand-sparkles"
};

/** Texto corrido de uma descrição em HTML, curto o bastante para uma dica. */
export function textoPuro(html, limite = 280) {
  const doc = new DOMParser().parseFromString(String(html ?? ""), "text/html");
  const limpo = doc.body.textContent
    .replace(/@\w+\[[^\]]*\]\{([^}]*)\}/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
  return limpo.length > limite ? `${limpo.slice(0, limite).trimEnd()}…` : limpo;
}

/**
 * Lê "12", "+3" ou "-4" digitado num medidor.
 * @returns {number|null} Null se não for um número.
 */
export function lerValor(digitado, atual, maximo) {
  const partes = /^\s*([+-]?)\s*(\d+)\s*$/.exec(String(digitado));
  if (!partes) return null;
  const numero = Number(partes[2]);
  const novo = partes[1] === "+" ? atual + numero : partes[1] === "-" ? atual - numero : numero;
  return Math.min(Math.max(novo, 0), Math.max(0, maximo));
}

const abrir = (item) => () => item.sheet.render(true);

/** Aparência comum a todo botão que representa um item. */
function botaoDeItem(item, dados) {
  const generica = !item.img || item.img.startsWith("icons/svg/");
  return {
    nome: item.name,
    img: item.img,
    // Imagem genérica se repete entre itens: sem o nome não dá para distinguir.
    legenda: generica ? item.name : "",
    abrir: abrir(item),
    ...dados
  };
}

const linhaDano = (item) =>
  item.system.dano && item.system.dano !== "0" ? `${loc("ODRITE.Dano")}: ${item.system.dano}` : "";

const linhaDurabilidade = ({ system: { durabilidade } }) =>
  durabilidade?.max ? `${loc("ODRITE.Durabilidade")}: ${durabilidade.value}/${durabilidade.max}` : "";

/* ---------------------------------------- */
/*  Armas, escudos e mãos                   */
/* ---------------------------------------- */

function dicaDeArma(item) {
  const atributo = item.parent.system.atributos[item.system.atributo];
  return [
    `${loc(ODRITE.atributos[item.system.atributo])}: ${atributo?.value ?? "—"}`,
    linhaDano(item),
    item.system.propriedade ? `${loc("ODRITE.Propriedade")}: ${item.system.propriedade}` : "",
    item.system.alcance ? `${loc("ODRITE.Alcance")}: ${item.system.alcance}` : "",
    linhaDurabilidade(item)
  ];
}

function botaoDeArma(actor, item) {
  const municao = item.system.tipoMunicao;
  const recarregar = item.system.exigeRecarga && !item.system.carregada;
  return botaoDeItem(item, {
    sub: [loc("ODRITE.Arma"), item.system.categoria].filter(Boolean).join(" · "),
    linhas: dicaDeArma(item),
    selo: municao ? String(actor.system.recursos.municao[municao] ?? 0) : item.system.dano,
    icone: recarregar ? "fa-rotate-right" : "",
    motivo: recarregar
      ? motivoSemManobra(actor)
      : motivoArmaIndisponivel(actor, item) || motivoSemManobra(actor, "atacar"),
    dica: texto(recarregar ? "Dica.Recarregar" : "Dica.Atacar"),
    acao: recarregar ? () => recarregarArma(actor, item) : () => actor.rollAtaque(item.id)
  });
}

/** Mão livre para receber o item; com as duas ocupadas, a de costume. */
function maoPreferida(actor, item) {
  const ocupada = (mao) => actor.items.some((i) => seguradoEm(i, mao));
  const ordem = item.type === "escudo" ? ["esquerda", "direita"] : ["direita", "esquerda"];
  return ordem.find((mao) => !ocupada(mao)) ?? ordem[0];
}

function seguradoEm(item, mao) {
  return ["arma", "escudo"].includes(item.type) && botoesDeMao(item).some((m) => m.chave === mao && m.ativa);
}

function botaoDeSacar(actor, item) {
  const arma = item.type === "arma";
  return botaoDeItem(item, {
    sub: `${loc(arma ? "ODRITE.Arma" : "ODRITE.Escudo")} · ${texto("Guardado")}`,
    linhas: arma ? dicaDeArma(item) : [linhaDurabilidade(item)],
    selo: arma ? item.system.dano : "",
    guardado: true,
    motivo: motivoSemManobra(actor, "sacar"),
    dica: texto("Dica.Sacar"),
    acao: () => alternarMao(actor, item, maoPreferida(actor, item)),
    // Arma de duas mãos ocupa as duas de qualquer jeito: não há o que escolher.
    extras: arma && item.system.maos === "2 mãos" ? [] : botoesDeMao(item).map(({ chave, label }) => ({
      rotulo: texto(`Sigla.${chave}`),
      nome: texto("SacarNaMao", { item: item.name, mao: label }),
      acao: () => alternarMao(actor, item, chave)
    }))
  });
}

function montarMaos(actor) {
  return ["direita", "esquerda"].map((mao) => {
    const rotulo = loc(`ODRITE.Mao.${mao}`);
    const item = actor.items.find((i) => seguradoEm(i, mao));

    if (!item) {
      // Firmar a segunda mão numa arma "1 ou 2 mãos" sai de graça.
      const firmavel = actor.items.find(
        (i) => i.type === "arma" && i.system.maos === "1 ou 2 mãos" && i.system.empunhado
      );
      return {
        nome: rotulo,
        rotulo,
        icone: "fa-hand",
        vazia: true,
        sub: texto("MaoVazia"),
        linhas: [],
        dica: firmavel ? texto("Dica.Firmar", { item: firmavel.name }) : "",
        acao: firmavel ? () => alternarMao(actor, firmavel, mao) : null
      };
    }

    const base = item.type === "arma"
      ? botaoDeArma(actor, item)
      : botaoDeItem(item, {
          sub: loc("ODRITE.Escudo"),
          linhas: [linhaDurabilidade(item), texto("EscudoDefesa")],
          dica: texto("Dica.Abrir"),
          acao: abrir(item)
        });

    return {
      ...base,
      rotulo,
      legenda: "",
      extras: [{
        icone: "fa-arrow-down",
        nome: texto("Guardar", { item: item.name }),
        acao: () => alternarMao(actor, item, mao)
      }]
    };
  });
}

/* ---------------------------------------- */
/*  Conjurações, habilidades e itens        */
/* ---------------------------------------- */

function botaoDeMagia(actor, item) {
  const marcada = (flag) => (actor.getFlag("odrite", flag) ?? []).some((a) => a.itemId === item.id);
  const ativa = marcada("conjuracoesAtivas") || marcada("conjuracoesRodada");
  const { system } = item;
  const icone = item.img?.startsWith("icons/svg/") ? ICONE_POR_ANIMACAO[system.animacao] : "";
  return botaoDeItem(item, {
    img: icone ? "" : item.img,
    icone,
    sub: [system.caminho, loc(ODRITE.duracoesMagia[system.duracao])].filter(Boolean).join(" · "),
    linhas: [
      system.alcance ? `${loc("ODRITE.Magia.Alcance")}: ${system.alcance}` : "",
      linhaDano(item),
      system.cura && system.cura !== "0" ? `${loc("ODRITE.Magia.Cura")}: ${system.cura}` : "",
      ativa ? texto("EmEfeito") : "",
      textoPuro(system.descricao)
    ],
    ativa,
    motivo: motivoSemConjurar(actor, item),
    dica: texto("Dica.Conjurar"),
    acao: () => actor.rollMagia(item.id)
  });
}

function botaoDeHabilidade(actor, item) {
  const { tipo } = item.system;
  const passiva = tipo === "passiva";
  const ativa = (actor.getFlag("odrite", "conjuracoesAtivas") ?? []).some((a) => a.itemId === item.id);
  return botaoDeItem(item, {
    sub: `${loc("ODRITE.Habilidades")} · ${loc(ODRITE.tiposHabilidade[tipo])}`,
    linhas: [
      tipo === "ativa" ? texto("CustaFadiga") : "",
      ativa ? texto("EmEfeito") : "",
      textoPuro(item.system.descricao)
    ],
    passiva,
    ativa,
    dica: texto(passiva ? "Dica.Abrir" : "Dica.Usar"),
    acao: passiva ? abrir(item) : () => actor.rollHabilidade(item.id)
  });
}

function botaoDeMochila(actor, item) {
  const usavel = ehConsumivel(item);
  return botaoDeItem(item, {
    sub: usavel ? loc(ODRITE.consumiveis[item.system.funcao]) : loc("ODRITE.Mochila"),
    linhas: [textoPuro(item.system.descricao)],
    selo: String(item.system.quantidade ?? 0),
    passiva: !usavel,
    dica: texto(usavel ? "Dica.Consumir" : "Dica.Abrir"),
    acao: usavel ? () => usarConsumivel(actor, item) : abrir(item)
  });
}

function botoesDeAtributo(actor) {
  return Object.entries(ODRITE.atributos).map(([chave, rotulo]) => ({
    nome: loc(rotulo),
    numero: actor.system.atributos[chave].value,
    legenda: loc(rotulo),
    sub: texto("Atributo"),
    linhas: [],
    dica: texto("Dica.Testar"),
    acao: () => actor.rollAtributo(chave)
  }));
}

/** Saídas de Caído, Imobilizado e Sangrando: só existem enquanto servem. */
function botoesDeSituacao(actor) {
  const combatant = combatantDoAtor(actor);
  const restam = combatant
    ? (actor.system.manobrasPorRodada ?? 0) - (combatant.getFlag("odrite", "manobrasUsadas") ?? 0)
    : Infinity;
  const semSaldo = restam < 1 ? loc("ODRITE.Aviso.SemManobrasDisponiveis") : "";

  return [
    // Estancar é pago em Manobras: sem combatente não há de onde cobrar, e a função não faz nada.
    combatant && { chave: "sangrando", nome: loc("ODRITE.Combate.EstancarSangramento"), icone: "fa-droplet-slash", motivo: motivoSemManobra(actor), acao: () => estancarSangramento(actor) },
    { chave: "caido", nome: texto("Levantar"), icone: "fa-person-arrow-up-from-line", motivo: semSaldo, acao: () => levantarSe(actor) },
    { chave: "imobilizado", nome: texto("Libertar"), icone: "fa-link-slash", motivo: semSaldo, acao: () => libertarSe(actor) }
  ]
    .filter((b) => b && condicaoNomeada(actor, b.chave))
    .map((b) => ({
      ...b,
      legenda: b.nome,
      sub: loc(ODRITE.condicoesNomeadas[b.chave]),
      linhas: [],
      urgente: true,
      dica: texto("Dica.Usar")
    }));
}

/** Movimentar, Resguardar e afins: o clique declara a manobra e a cobra. */
function botoesDeclarados(actor) {
  const combatant = combatantDoAtor(actor);

  return Object.entries(ODRITE.manobrasDeclaradas).map(([chave, icone]) => {
    const rotulo = (parte, dados) => game.i18n.format(`ODRITE.ManobraDeclarada.${chave}.${parte}`, dados ?? {});
    const nome = rotulo("Nome");
    const ativa = chave === "resguardar" && !!combatant?.getFlag("odrite", "resguardado");
    const metros = ["movimentar", "desvencilhar"].includes(chave) ? metrosDaManobra(actor, chave) : null;

    const extras = [];
    if (ativa) {
      extras.push({ icone: "fa-xmark", nome: texto("EncerrarResguardo"), acao: () => encerrarResguardo(actor) });
    } else if (combatant && chave !== "qualquer") {
      extras.push({
        rotulo: "0",
        nome: texto("SemGastar", { manobra: nome }),
        acao: () => declararManobra(actor, chave, { semCusto: true })
      });
    }

    return {
      nome,
      icone,
      legenda: rotulo("Legenda"),
      selo: metros === null ? "" : `${metros}m`,
      sub: loc("ODRITE.ManobrasDeCombate"),
      linhas: [rotulo("Regra", { metros })],
      ativa,
      motivo: motivoManobraDeclarada(actor, chave),
      dica: texto(chave === "golpeOportuno" ? "Dica.GolpeOportuno" : "Dica.Declarar"),
      acao: () => declararManobra(actor, chave),
      extras
    };
  });
}

/* ---------------------------------------- */
/*  Inimigos                                */
/* ---------------------------------------- */

function botaoDeManobra(actor, item) {
  const { system } = item;
  const ofensiva = system.ofensiva;
  return botaoDeItem(item, {
    sub: ofensiva
      ? `${loc(ODRITE.tiposAtaque[system.tipoAtaque])} · ${loc("ODRITE.Custo")} ${system.custo}`
      : loc("ODRITE.ManobrasDeCombate"),
    linhas: [
      ofensiva ? linhaDano(item) : "",
      system.propriedade ? `${loc("ODRITE.Propriedade")}: ${system.propriedade}` : "",
      linhaDurabilidade(item),
      textoPuro(system.descricao)
    ],
    selo: ofensiva ? system.dano : "",
    passiva: !ofensiva,
    motivo: ofensiva ? motivoSemManobra(actor, "atacar", system.custo ?? 1) : "",
    dica: texto(ofensiva ? "Dica.Atacar" : "Dica.Abrir"),
    acao: ofensiva ? () => actor.rollManobra(item.id) : abrir(item)
  });
}

function abasDeInimigo(actor, doTipo) {
  const sorteio = actor.tabelaDeSorteio().size
    ? [{
        nome: loc("ODRITE.Sorteio.Atacar"),
        legenda: loc("ODRITE.Sorteio.Atacar"),
        icone: "fa-dice",
        sub: loc("ODRITE.Sorteio.Tag"),
        linhas: [loc("ODRITE.Sorteio.Explicacao")],
        motivo: motivoSemManobra(actor, "atacar"),
        dica: texto("Dica.Atacar"),
        acao: () => actor.rollAtaqueSorteado()
      }]
    : [];
  const manobras = doTipo("manobra").map((i) => botaoDeManobra(actor, i));
  const habilidades = doTipo("habilidadeInimigo").map((item) => botaoDeItem(item, {
    sub: loc("ODRITE.Habilidades"),
    linhas: [textoPuro(item.system.descricao)],
    passiva: true,
    dica: texto("Dica.Abrir"),
    acao: abrir(item)
  }));

  return [
    { id: "combate", rotulo: texto("Aba.Combate"), botoes: [...botoesDeSituacao(actor), ...sorteio, ...usaveisPrimeiro([...manobras, ...botoesDeclarados(actor)])] },
    { id: "habilidades", rotulo: loc("ODRITE.Aba.Habilidades"), botoes: habilidades },
    { id: "atributos", rotulo: texto("Aba.Atributos"), botoes: botoesDeAtributo(actor) }
  ];
}

/* ---------------------------------------- */
/*  Modelo completo                         */
/* ---------------------------------------- */

const usaveisPrimeiro = (botoes) => [...botoes.filter((b) => !b.passiva), ...botoes.filter((b) => b.passiva)];

function abasDePersonagem(actor, doTipo) {
  const armas = doTipo("arma");
  const guardados = [...armas, ...doTipo("escudo")].filter((i) => !i.system.empunhado);
  const magias = doTipo("magia").map((i) => botaoDeMagia(actor, i));
  const habilidades = usaveisPrimeiro(doTipo("habilidade").map((i) => botaoDeHabilidade(actor, i)));
  const mochila = usaveisPrimeiro(
    doTipo("item").filter((i) => !i.system.slotEspecial).map((i) => botaoDeMochila(actor, i))
  );

  return [
    {
      id: "combate",
      rotulo: texto("Aba.Combate"),
      botoes: [
        ...botoesDeSituacao(actor),
        ...armas.filter((i) => i.system.empunhado).map((i) => botaoDeArma(actor, i)),
        ...botoesDeclarados(actor),
        ...guardados.map((i) => botaoDeSacar(actor, i)),
        ...magias,
        ...habilidades.filter((b) => !b.passiva),
        ...mochila.filter((b) => !b.passiva)
      ]
    },
    { id: "magias", rotulo: loc("ODRITE.Aba.Magias"), botoes: magias },
    { id: "habilidades", rotulo: loc("ODRITE.Aba.Habilidades"), botoes: habilidades },
    { id: "itens", rotulo: texto("Aba.Itens"), botoes: mochila },
    { id: "atributos", rotulo: texto("Aba.Atributos"), botoes: botoesDeAtributo(actor) }
  ];
}

function montarCondicoes(actor) {
  const icones = Object.fromEntries(ODRITE.statusEffects.map((s) => [s.id, s.img]));
  const condicoes = actor.items.filter((i) => i.type === "condicao").map((item) => {
    const { valor, chave, permanente, duracaoRodadas, intensidade } = item.system;
    return {
      nome: item.name,
      img: icones[chave] ?? item.img,
      selo: chave === "sangrando" && intensidade > 1 ? String(intensidade) : "",
      linhas: [
        valor ? `${loc("ODRITE.Condicao.Valor")}: ${valor > 0 ? "+" : ""}${valor}` : "",
        permanente ? loc("ODRITE.Condicao.Permanente") : `${loc("ODRITE.Condicao.DuracaoRodadas")}: ${duracaoRodadas}`,
        textoPuro(item.system.descricao)
      ],
      abrir: abrir(item)
    };
  });

  if (actor.system.morto) {
    condicoes.unshift({ nome: loc("ODRITE.Morte.Tag"), img: icones.morto, linhas: [] });
  } else if (actor.system.inconsciente) {
    condicoes.unshift({ nome: loc("ODRITE.Morte.InconscienteTag"), img: icones.inconsciente, linhas: [] });
  }
  return condicoes;
}

function montarManobras(actor) {
  const combatant = combatantDoAtor(actor);
  const max = actor.system.manobrasPorRodada ?? 0;
  const usadas = combatant ? Math.min(combatant.getFlag("odrite", "manobrasUsadas") ?? 0, max) : 0;
  const livresUsadas = combatant?.getFlag("odrite", "acoesLivresUsadas") ?? {};

  return {
    max,
    usadas,
    marcar: combatant ? (valor) => combatant.setFlag("odrite", "manobrasUsadas", valor) : null,
    livres: Object.entries(orcamentoAcoesLivres(actor)).map(([tipo, total]) => ({
      nome: loc(ODRITE.acoesLivres[tipo] ?? tipo),
      total,
      restantes: Math.max(0, total - (livresUsadas[tipo] ?? 0))
    }))
  };
}

/** Se é a vez deste ator no combate em andamento. */
function estaNaVez(actor) {
  const combatant = combatantDoAtor(actor);
  return !!combatant && !!game.combat?.started && game.combat.combatant?.id === combatant.id;
}

export function montarModelo(actor) {
  const { system } = actor;
  const personagem = actor.type === "character";
  const doTipo = (tipo) => actor.items.filter((i) => i.type === tipo).sort((a, b) => a.sort - b.sort);
  const abas = personagem ? abasDePersonagem(actor, doTipo) : abasDeInimigo(actor, doTipo);

  return {
    nome: actor.name,
    img: actor.img,
    vitalidade: { valor: system.vitalidade.value, max: system.vitalidade.maxEfetivo ?? system.vitalidade.max },
    fadiga: personagem
      ? {
          valor: system.fadiga.value,
          max: system.fadiga.limite,
          estagio: system.fadiga.estagio,
          rotulo: loc(`ODRITE.EstagioFadiga.${system.fadiga.estagio}`)
        }
      : null,
    macula: personagem
      ? {
          valor: system.macula,
          max: MACULA_MAXIMA,
          efeitos: Array.fromRange(system.macula, 1).map((n) => loc(`ODRITE.Macula.Efeito.${n}`))
        }
      : null,
    manobras: montarManobras(actor),
    condicoes: montarCondicoes(actor),
    maos: personagem ? montarMaos(actor) : [],
    abas: abas.filter((aba) => aba.botoes.length),
    naVez: estaNaVez(actor)
  };
}
