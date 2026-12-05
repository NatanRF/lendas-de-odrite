import { ODRITE } from "../config.mjs";
import { alvoDeAgilidade, motivoArmaIndisponivel } from "../helpers/combate.mjs";
import { temCondicao } from "../helpers/condicoes.mjs";
import { rolarTesteRollUnder } from "../helpers/dice.mjs";

/**
 * Segundo ataque com duas armas. Regra em teste, ainda fora do livro.
 *
 * Depois de Atacar com uma arma em cada mão, o personagem pode tentar um golpe
 * com a outra dentro da mesma Manobra: passa num teste de Agilidade e ataca;
 * falha e recebe 1 Ponto de Fadiga. Quem oferece é `depois-do-ataque.mjs`.
 */

const texto = (chave, dados) => game.i18n.format(`ODRITE.DuasArmas.${chave}`, dados ?? {});

const MAO_OPOSTA = { direita: "esquerda", esquerda: "direita" };

/** A arma na outra mão, se há uma e ela pode atacar agora. */
function outraArma(actor, arma) {
  const mao = MAO_OPOSTA[arma.system.empunhado];
  if (!mao || temCondicao(actor, "imobilizado")) return null;

  const outra = actor.items.find((i) => i.type === "arma" && i.system.empunhado === mao);
  return outra && !motivoArmaIndisponivel(actor, outra) ? outra : null;
}

/**
 * @param {Actor} actor
 * @param {Item} arma A arma que acabou de atacar.
 * @param {Actor} alvo Alvo do primeiro golpe. Marcar outro antes de responder
 *   muda a mira.
 * @returns {object|null} Opção para a janela, ou null se a regra não se aplica.
 */
export function opcaoSegundoAtaque(actor, arma, alvo) {
  const outra = game.settings.get("odrite", "ataqueDuasArmas") ? outraArma(actor, arma) : null;
  if (!outra) return null;
  return {
    icone: "fa-khanda",
    rotulo: texto("Tentar", { outra: outra.name }),
    explicacao: texto("TentarExplica", { alvo: alvoDeAgilidade(actor) }),
    executar: () => tentarSegundoAtaque(actor, outra, alvo)
  };
}

async function tentarSegundoAtaque(actor, outra, alvo) {
  const resultado = await rolarTesteRollUnder({
    titulo: texto("Teste"),
    alvo: actor.system.atributos.agilidade.value,
    atributoLabel: game.i18n.localize(ODRITE.atributos.agilidade),
    modificadores: actor._modificadoresBase("agilidade"),
    tipoTeste: "manobra",
    atributoChave: "agilidade",
    // A tentativa já foi declarada na janela; desistir aqui fugiria do risco.
    obrigatorio: true,
    actor
  });

  if (!resultado.sucesso) {
    await actor.update({ "system.fadiga.value": actor.system.fadiga.value + 1 });
    return ChatMessage.create({
      content: `<p>${texto("Falhou", { nome: actor.name, outra: outra.name })}</p>`,
      speaker: ChatMessage.getSpeaker({ actor })
    });
  }

  const marcado = [...game.user.targets][0]?.actor;
  return actor.rollAtaque(outra.id, marcado ?? alvo, { semManobra: true });
}

Hooks.once("init", () => {
  game.settings.register("odrite", "ataqueDuasArmas", {
    name: "ODRITE.Ajuste.ataqueDuasArmas.Nome",
    hint: "ODRITE.Ajuste.ataqueDuasArmas.Dica",
    scope: "world",
    config: true,
    type: Boolean,
    default: false
  });
});
