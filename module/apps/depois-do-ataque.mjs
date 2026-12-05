import { desestabilizar, motivoArmaIndisponivel, podeDesestabilizar } from "../helpers/combate.mjs";
import { opcaoSegundoAtaque } from "./duas-armas.mjs";
import { habilidadeDisponivel } from "./habilidades-reativas.mjs";
import { decidir, dispensar } from "./janela-decisao.mjs";

/**
 * O que o atacante pode fazer assim que o golpe tem desfecho: Desestabilizar e
 * Filetar, se causou dano, e o segundo ataque com duas armas. Tudo numa janela
 * só, que volta enquanto sobrar o que escolher.
 */

const texto = (chave, dados) => game.i18n.format(`ODRITE.DepoisDoAtaque.${chave}`, dados ?? {});

// Ofertas em andamento, da espera pela defesa do alvo até a última resposta.
// Um mesmo personagem pode ter mais de uma: o golpe extra abre a própria oferta
// dentro da oferta do golpe que o concedeu.
const ofertas = new Set();

function encerrar(oferta) {
  ofertas.delete(oferta);
  if (oferta.chave) dispensar(oferta.chave);
}

/** Atacar de novo ou passar a vez vale como recusa. */
export function desistirDasOfertas(actor) {
  for (const oferta of [...ofertas]) {
    if (oferta.uuid === actor.uuid) encerrar(oferta);
  }
}

Hooks.on("updateCombat", (combate, mudancas) => {
  if (!("turn" in mudancas) && !("round" in mudancas)) return;
  for (const oferta of [...ofertas]) encerrar(oferta);
});

/**
 * Espera o alvo se defender. O texto final do card é a última coisa que a
 * defesa grava, junto com o dano que passou.
 * @param {ChatMessage} mensagem
 * @returns {Promise<boolean>} Se o golpe causou dano.
 */
function danoDepoisDaDefesa(mensagem) {
  return new Promise((resolver) => {
    const concluir = (causou) => {
      Hooks.off("updateChatMessage", aoMudar);
      Hooks.off("deleteChatMessage", aoApagar);
      resolver(causou);
    };
    const aoMudar = Hooks.on("updateChatMessage", (outra, mudancas) => {
      if (outra.id !== mensagem.id || !("content" in mudancas)) return;
      concluir(outra.getFlag("odrite", "defesaPendente").danoSofrido > 0);
    });
    const aoApagar = Hooks.on("deleteChatMessage", (outra) => {
      if (outra.id === mensagem.id) concluir(false);
    });
  });
}

function opcaoDesestabilizar(actor, alvo) {
  const habilidade = habilidadeDisponivel(actor, "Desestabilizar");
  if (!habilidade || !podeDesestabilizar(alvo)) return null;
  return {
    icone: "fa-person-falling",
    rotulo: habilidade.name,
    explicacao: texto("Desestabilizar", { alvo: alvo.name }),
    executar: async () => {
      await actor.rollHabilidade(habilidade.id);
      await desestabilizar(alvo);
    }
  };
}

function opcaoFiletar(actor, arma, alvo, contraAtaque) {
  const habilidade = habilidadeDisponivel(actor, "Filetar");
  if (!habilidade || motivoArmaIndisponivel(actor, arma)) return null;
  return {
    icone: "fa-utensils",
    rotulo: habilidade.name,
    explicacao: texto("Filetar", { alvo: alvo.name, arma: arma.name }),
    executar: () => actor.rollAtaque(arma.id, alvo, {
      semManobra: true,
      semFiletar: true,
      contraAtaque,
      aoConfirmar: () => actor.rollHabilidade(habilidade.id)
    })
  };
}

/**
 * @param {Actor} actor
 * @param {Item} arma A arma usada.
 * @param {Actor} alvo
 * @param {{defesa: ChatMessage|null, causouDano: boolean}} golpe
 * @param {object} opcoes
 * @param {boolean} opcoes.segundoAtaque O golpe foi uma Manobra Atacar.
 * @param {boolean} opcoes.filetar O golpe pode render outro por Filetar.
 * @param {boolean} opcoes.contraAtaque O golpe era resposta a outro.
 */
export async function oferecerDepoisDoAtaque(actor, arma, alvo, golpe, { segundoAtaque, filetar, contraAtaque }) {
  if (actor.type !== "character") return;

  const restantes = new Set(["desestabilizar"]);
  if (filetar) restantes.add("filetar");
  if (segundoAtaque) restantes.add("segundoAtaque");

  const listar = (causouDano) => {
    if (actor.system.inconsciente || actor.system.morto) return [];
    const ferido = causouDano && alvo.system.vitalidade.value > 0;
    const opcoes = {
      desestabilizar: () => ferido && opcaoDesestabilizar(actor, alvo),
      filetar: () => ferido && opcaoFiletar(actor, arma, alvo, contraAtaque),
      segundoAtaque: () => opcaoSegundoAtaque(actor, arma, alvo)
    };
    return [...restantes].map((id) => ({ id, ...(opcoes[id]() || {}) })).filter((o) => o.executar);
  };

  // Sem nada a oferecer nem no melhor caso, não há por que esperar a defesa.
  if (!listar(true).length) return;

  const oferta = { uuid: actor.uuid, chave: null };
  ofertas.add(oferta);
  try {
    const causouDano = golpe.defesa ? await danoDepoisDaDefesa(golpe.defesa) : golpe.causouDano;

    while (ofertas.has(oferta)) {
      const opcoes = listar(causouDano);
      if (!opcoes.length) return;

      // Chave nova a cada volta: a janela anterior pode ainda estar se fechando.
      oferta.chave = `depois-do-ataque-${foundry.utils.randomID()}`;
      const id = await perguntar(oferta.chave, actor, arma, alvo, opcoes);
      if (!id || !ofertas.has(oferta)) return;

      // Com a janela aberta, a arma pode ter sido guardada ou o alvo, caído.
      const escolhida = listar(causouDano).find((o) => o.id === id);
      if (!escolhida) {
        ui.notifications.warn(texto("NaoVale"));
        continue;
      }

      restantes.delete(id);
      // O golpe de Filetar oferece o próprio Desestabilizar.
      if (id === "filetar") restantes.delete("desestabilizar");
      await escolhida.executar();
      if (id === "segundoAtaque") return;
    }
  } finally {
    ofertas.delete(oferta);
  }
}

function perguntar(chave, actor, arma, alvo, opcoes) {
  const { value: fadiga, limite } = actor.system.fadiga;
  const trocaDeAlvo = opcoes.some((o) => o.id === "segundoAtaque") ? ` ${texto("TrocarAlvo")}` : "";
  return decidir({
    chave,
    icone: "fa-khanda",
    titulo: () => texto("Titulo", { nome: actor.name }),
    prazo: (segundos) => texto("Prazo", { segundos }),
    montar: () => ({
      pergunta: texto("Pergunta", { nome: actor.name, alvo: alvo.name, arma: arma.name }),
      detalhe: texto("Detalhe", { fadiga, limite }) + trocaDeAlvo,
      opcoes: [
        ...opcoes.map(({ id, icone, rotulo, explicacao }) => ({ icone, rotulo, explicacao, resposta: id })),
        {
          icone: "fa-xmark",
          rotulo: texto("Parar"),
          explicacao: texto("PararExplica"),
          discreta: true,
          resposta: null
        }
      ]
    }),
    respostaPadrao: null
  });
}
