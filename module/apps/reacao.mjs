import {
  alvoDeAgilidade,
  equipamentoIntacto,
  montarOpcoesDefesa,
  podePagarDefesa,
  resolverDefesa
} from "../helpers/combate.mjs";
import { combatantDoAtor } from "../helpers/combatentes.mjs";
import { dispensar, enfileirar } from "./janela-decisao.mjs";

/**
 * Janela de reação: quando um golpe acerta, a escolha da Manobra Defensiva
 * aparece na tela de quem responde pelo alvo, com tempo contado.
 *
 * É o único lugar onde se responde: o chat só registra o golpe e o desfecho.
 * Por isso a janela não fecha sem resposta, volta ao recarregar a página e
 * passa para o mestre se quem responderia sair do jogo.
 */

const texto = (chave, dados) => game.i18n.format(`ODRITE.Reacao.${chave}`, dados ?? {});

const ICONES = {
  esquivar: "fa-person-running",
  aparar: "fa-khanda",
  bloquear: "fa-shield-halved",
  mitigar: "fa-shirt",
  manobraDefensiva: "fa-shield",
  nenhuma: "fa-xmark"
};

// Golpe sem resposta de uma sessão passada não reaparece ao abrir o mundo.
const VALIDADE_MS = 10 * 60 * 1000;

/** Se o golpe ainda espera resposta e cabe a este usuário dá-la. */
function cabeAMim(mensagem) {
  const pendente = mensagem.getFlag("odrite", "defesaPendente");
  if (!pendente || pendente.resolvida) return false;
  const alvo = fromUuidSync(pendente.alvoUuid);
  return !!alvo && !!quemResponde(alvo)?.isSelf;
}

/** Alguém entrou ou saiu: os golpes pendentes podem ter mudado de mãos. */
function redistribuir() {
  for (const mensagem of game.messages) {
    if (Date.now() - mensagem.timestamp > VALIDADE_MS) continue;
    if (cabeAMim(mensagem)) enfileirar(pedidoDeDefesa(mensagem));
    else dispensar(mensagem.id);
  }
}

/**
 * Uma pessoa só recebe a janela, senão o prazo venceria uma vez em cada tela:
 * quem joga com o personagem, outra pessoa que o controle, ou o mestre.
 * @param {Actor} alvo
 * @returns {User|null}
 */
export function quemResponde(alvo) {
  const donos = game.users.filter((u) => u.active && !u.isGM && alvo.testUserPermission(u, "OWNER"));
  return donos.find((u) => u.character?.id === alvo.id) ?? donos[0] ?? game.users.activeGM;
}

/** O que cada escolha faz, numa linha, para decidir sem abrir o livro. */
function explicar(actor, opcao, { dano, tipoAtaque }) {
  const defesa = opcao.tipo === "manobraDefensiva"
    ? actor.items.get(opcao.itemId)?.system.tipoDefesa
    : opcao.tipo;

  switch (defesa) {
    case "esquivar":
      return texto("Esquivar", {
        alvo: alvoDeAgilidade(actor, tipoAtaque === "distancia" ? -4 : 0),
        metade: Math.floor(dano / 2)
      });
    case "aparar":
      return texto("Aparar", { alvo: alvoDeAgilidade(actor) });
    case "bloquear":
    case "mitigar": {
      const item = equipamentoIntacto(actor, defesa === "bloquear" ? "escudo" : "armadura");
      return texto("Desgaste", { item: item.name, durabilidade: item.system.durabilidade.value });
    }
    case "nenhuma":
      return texto("Nenhuma", { dano });
    default:
      return texto("Anula");
  }
}

/** @returns {import("./janela-decisao.mjs").Pedido} */
function pedidoDeDefesa(mensagem) {
  const pendente = mensagem.getFlag("odrite", "defesaPendente");
  const buscarAlvo = () => fromUuidSync(pendente.alvoUuid);

  return {
    chave: mensagem.id,
    icone: "fa-shield-halved",
    titulo: () => texto("Titulo", { nome: buscarAlvo()?.name ?? "" }),
    prazo: (segundos) => texto("Prazo", { segundos }),

    montar() {
      const alvo = buscarAlvo();
      const max = alvo.system.manobrasPorRodada ?? 0;
      const usadas = combatantDoAtor(alvo)?.getFlag("odrite", "manobrasUsadas") ?? 0;

      return {
        pergunta: texto("Golpe", {
          atacante: fromUuidSync(pendente.atacanteUuid)?.name ?? "?", alvo: alvo.name, dano: pendente.dano
        }),
        detalhe: texto("Custo", { restam: Math.max(0, max - usadas), max }),
        opcoes: montarOpcoesDefesa(alvo, pendente.tipoAtaque, pendente.origem)
          .filter((opcao) => podePagarDefesa(alvo, opcao.tipo))
          .map((opcao) => ({
            icone: ICONES[opcao.tipo] ?? "fa-shield",
            rotulo: opcao.label,
            explicacao: explicar(alvo, opcao, pendente),
            discreta: opcao.tipo === "nenhuma",
            resposta: opcao
          }))
      };
    },

    respostaPadrao: { tipo: "nenhuma" },
    // Recusada (escudo guardado, mestre fora), a janela pergunta de novo.
    responder: ({ tipo, itemId }, opcoes) => resolverDefesa(mensagem, tipo, itemId, opcoes)
  };
}

Hooks.once("init", () => {
  game.settings.register("odrite", "tempoReacao", {
    name: "ODRITE.Ajuste.tempoReacao.Nome",
    hint: "ODRITE.Ajuste.tempoReacao.Dica",
    scope: "world",
    config: true,
    type: new foundry.data.fields.NumberField({
      required: true, nullable: false, integer: true, min: 0, max: 120, step: 5, initial: 20
    })
  });
});

Hooks.on("createChatMessage", (mensagem) => {
  if (cabeAMim(mensagem)) enfileirar(pedidoDeDefesa(mensagem));
});
Hooks.once("ready", redistribuir);
Hooks.on("userConnected", redistribuir);

// Respondida em outra tela ou apagada: a janela não tem mais o que perguntar.
Hooks.on("updateChatMessage", (mensagem) => {
  if (mensagem.getFlag("odrite", "defesaPendente")?.resolvida) dispensar(mensagem.id);
});
Hooks.on("deleteChatMessage", (mensagem) => dispensar(mensagem.id));
