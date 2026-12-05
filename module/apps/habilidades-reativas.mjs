import {
  armasCorpoACorpo,
  motivoArmaIndisponivel,
  quandoPerdeManobra,
  tirarManobra
} from "../helpers/combate.mjs";
import { combatantDoAtor } from "../helpers/combatentes.mjs";
import { rolarNovamente } from "../helpers/dice.mjs";
import { decidir } from "./janela-decisao.mjs";
import { quemResponde } from "./reacao.mjs";

/**
 * Habilidades ativas que se decidem no meio do combate. Em vez de o jogador ter
 * de lembrar delas, a janela aparece no momento em que podem ser usadas.
 *
 * Cada momento abre uma janela só, com todas as habilidades que cabem nele.
 */

const texto = (chave, dados) => game.i18n.format(`ODRITE.HabilidadeReativa.${chave}`, dados ?? {});

const GOLPE_PRECISO = "Golpe Preciso";
const GOLPE_LIMITANTE = "Golpe Limitante";

/**
 * A habilidade, se o personagem a tem e pode pagar por ela. O ponto de Fadiga
 * que o derrubaria inconsciente não é oferecido.
 */
export function habilidadeDisponivel(actor, nome) {
  if (actor.type !== "character" || actor.system.inconsciente || actor.system.morto) return null;
  const { value, limite } = actor.system.fadiga;
  if (value + 1 >= limite) return null;
  return actor.items.find((i) => i.type === "habilidade" && i.system.tipo === "ativa" && i.name === nome) ?? null;
}

const detalheDeCusto = (actor) => texto("Custo", {
  fadiga: actor.system.fadiga.value,
  limite: actor.system.fadiga.limite
});

const opcaoNenhuma = () => ({
  icone: "fa-xmark",
  rotulo: texto("Nenhuma"),
  explicacao: texto("NenhumaExplica"),
  discreta: true,
  resposta: null
});

// ---- Durante o próprio ataque ----

/** Golpe Preciso: no erro interessa o d20; no acerto, o Dado de Treinamento. */
function opcaoGolpePreciso(atacante, resultado) {
  const habilidade = habilidadeDisponivel(atacante, GOLPE_PRECISO);
  if (!habilidade) return null;

  const beneficio = resultado.resultadoSecundario === 1;
  if (resultado.acertou) {
    if (beneficio) return null;
    return {
      icone: "fa-dice",
      rotulo: habilidade.name,
      explicacao: texto(resultado.acertoAbsoluto ? "PrecisoFatal" : "PrecisoTreinamento", {
        faces: atacante.system.dadoTreinamento
      }),
      resposta: { habilidade, dado: "secundario" }
    };
  }

  // Dado de Treinamento 1 já dá uma nova rolagem de graça.
  if (beneficio && !resultado.falhaAbsoluta) return null;
  return {
    icone: "fa-dice-d20",
    rotulo: habilidade.name,
    explicacao: texto("PrecisoAcerto", { alvo: resultado.alvoEfetivo }),
    resposta: { habilidade, dado: "principal" }
  };
}

function opcaoGolpeLimitante(atacante, alvo) {
  const habilidade = habilidadeDisponivel(atacante, GOLPE_LIMITANTE);
  const quando = habilidade && quandoPerdeManobra(alvo);
  if (!quando) return null;
  return {
    icone: "fa-hand",
    rotulo: habilidade.name,
    explicacao: texto(quando === "agora" ? "LimitanteAgora" : "LimitanteProxima", { alvo: alvo.name }),
    resposta: { habilidade, limitar: true }
  };
}

/**
 * Oferece as habilidades que mudam um ataque já rolado, antes do desfecho e da
 * defesa do alvo.
 * @param {Actor} atacante
 * @param {Actor} alvo
 * @param {Item} arma
 * @param {object|null} resultado Null num acerto automático, que não tem dado.
 * @returns {Promise<object|null>} O resultado que vale, com o dado rolado de
 *   novo se foi o caso.
 */
export async function usarHabilidadesDeAtaque(atacante, alvo, arma, resultado) {
  let rolouDeNovo = false;

  while (true) {
    const fatal = resultado?.acertoAbsoluto && resultado.resultadoSecundario === 1;
    if (fatal) return resultado;

    const acertou = resultado?.acertou ?? true;
    const opcoes = [
      resultado && !rolouDeNovo ? opcaoGolpePreciso(atacante, resultado) : null,
      acertou ? opcaoGolpeLimitante(atacante, alvo) : null
    ].filter(Boolean);
    if (!opcoes.length) return resultado;

    const escolha = await decidir({
      icone: "fa-khanda",
      titulo: () => texto("TituloAtaque", { nome: atacante.name }),
      prazo: (segundos) => texto("Prazo", { segundos }),
      montar: () => ({
        pergunta: texto(acertou ? "Acertou" : "Errou", { nome: atacante.name, alvo: alvo.name, arma: arma.name }),
        detalhe: detalheDeCusto(atacante),
        opcoes: [...opcoes, opcaoNenhuma()]
      }),
      respostaPadrao: null
    });
    if (!escolha) return resultado;

    await atacante.rollHabilidade(escolha.habilidade.id);
    if (escolha.limitar) {
      await tirarManobra(alvo);
      return resultado;
    }

    resultado = await rolarNovamente(resultado, escolha.dado, escolha.habilidade.name);
    rolouDeNovo = true;
  }
}

// ---- Em resposta ao golpe de outro ----

const intacta = ({ system: { durabilidade } }) => !durabilidade?.max || durabilidade.value > 0;

/**
 * Habilidades que rendem um ataque imediato contra quem atacou, sem gastar
 * Manobra. O alcance é conferido pela mesa: a janela só o informa.
 */
const RESPOSTAS = {
  contraAtaque: {
    habilidade: "Contra Ataque",
    armas: (actor) => armasCorpoACorpo(actor).filter(intacta)
  },
  punirFalha: {
    habilidade: "Punir a Falha",
    armas: (actor) => actor.items.filter((i) =>
      i.type === "arma" && !motivoArmaIndisponivel(actor, i) && intacta(i))
  }
};

function podeResponder(actor, agressor, tipo) {
  const { habilidade, armas } = RESPOSTAS[tipo];
  return !!habilidadeDisponivel(actor, habilidade) &&
    !combatantDoAtor(actor)?.getFlag("odrite", "surpreendido") &&
    agressor.system.vitalidade.value > 0 &&
    armas(actor).length > 0;
}

async function oferecerResposta(actor, agressor, tipo) {
  const { habilidade: nome, armas } = RESPOSTAS[tipo];
  const armaId = await decidir({
    icone: "fa-khanda",
    // Conferido quando a janela vai abrir: outro golpe pode ter vindo antes.
    valido: () => podeResponder(actor, agressor, tipo),
    titulo: () => `${nome}: ${actor.name}`,
    prazo: (segundos) => texto("PrazoResposta", { segundos }),
    montar: () => ({
      pergunta: texto(`Pergunta.${tipo}`, { agressor: agressor.name, nome: actor.name }),
      detalhe: detalheDeCusto(actor),
      opcoes: [
        ...armas(actor).map((arma) => ({
          icone: "fa-khanda",
          rotulo: texto("AtacarCom", { arma: arma.name }),
          explicacao: texto("AtacarComExplica", { dano: arma.system.dano, alcance: arma.system.alcance || "-" }),
          resposta: arma.id
        })),
        opcaoNenhuma()
      ]
    }),
    respostaPadrao: null
  });
  if (!armaId) return;

  const habilidade = habilidadeDisponivel(actor, nome);
  if (!habilidade) return;
  return actor.rollAtaque(armaId, agressor, {
    semManobra: true,
    contraAtaque: true,
    // Só depois da caixa de dificuldade: desistir da rolagem não cobra Fadiga.
    aoConfirmar: () => actor.rollHabilidade(habilidade.id)
  });
}

/**
 * O golpe se resolve na tela de quem atacou ou defendeu, e a pergunta precisa
 * aparecer na de quem responde pelo personagem.
 */
function encaminharResposta(alvo, atacante, tipo) {
  if (!atacante || !habilidadeDisponivel(alvo, RESPOSTAS[tipo].habilidade)) return;

  const quem = quemResponde(alvo);
  if (!quem) return;
  if (quem.isSelf) {
    oferecerResposta(alvo, atacante, tipo);
    return;
  }
  quem.query("odrite.responderGolpe", { alvoUuid: alvo.uuid, atacanteUuid: atacante.uuid, tipo }, { timeout: 10000 })
    .catch((erro) => console.error("Lendas de Odrite | A resposta ao golpe não chegou ao jogador:", erro));
}

// Um golpe que já é resposta a outro não abre mais uma.
Hooks.on("odrite.golpeRecebido", ({ alvo, atacante, tipoAtaque, contraAtaque }) => {
  if (!contraAtaque && tipoAtaque === "corpoACorpo") encaminharResposta(alvo, atacante, "contraAtaque");
});
Hooks.on("odrite.golpeFalhou", ({ alvo, atacante, contraAtaque }) => {
  if (!contraAtaque) encaminharResposta(alvo, atacante, "punirFalha");
});

// Responde na hora: quem atacou não fica esperando a decisão.
CONFIG.queries["odrite.responderGolpe"] = async ({ alvoUuid, atacanteUuid, tipo }) => {
  const [alvo, atacante] = await Promise.all([fromUuid(alvoUuid), fromUuid(atacanteUuid)]);
  if (!alvo?.isOwner || !atacante || !Object.hasOwn(RESPOSTAS, tipo)) return false;
  oferecerResposta(alvo, atacante, tipo);
  return true;
};
