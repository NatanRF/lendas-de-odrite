import { rolarValor } from "./formula.mjs";

const AURA_TEMPLATE = "systems/odrite/templates/chat/aura-prompt.hbs";

/**
 * Conjurações do ator que estão ativas neste momento e têm o efeito pedido.
 *
 * Não há estado novo aqui: a ativação já é registrada pelas listas de Duração
 * (`conjuracoesAtivas` para Manutenção, `conjuracoesRodada` para Rodada), e o
 * item embutido continua sendo a fonte da fórmula e dos parâmetros.
 * @param {Actor} actor
 * @param {string} efeito
 * @returns {Item[]}
 */
export function magiasAtivasComEfeito(actor, efeito) {
  if (!actor) return [];
  const ativas = [
    ...(actor.getFlag("odrite", "conjuracoesAtivas") ?? []),
    ...(actor.getFlag("odrite", "conjuracoesRodada") ?? [])
  ];
  return ativas
    .map((a) => actor.items.get(a.itemId))
    .filter((item) => item?.type === "magia" && item.system.efeito === efeito);
}

/**
 * Registra um bônus de dano de uso único, para conjurações de Duração
 * Instantâneo — o efeito não fica "ativo", ele espera o próximo ataque.
 * @param {Actor} actor
 * @param {Item} item
 */
export function registrarBonusPendente(actor, item, { invertido = false } = {}) {
  return actor.setFlag("odrite", "bonusDanoPendente", {
    nome: item.name,
    formula: item.system.dano,
    tipoAtaque: item.system.bonusTipoAtaque,
    // Eco 6: "bônus vira penalidade" — o valor rolado entra subtraindo.
    invertido
  });
}

const combinaTipo = (exigido, tipoAtaque) => !exigido || exigido === tipoAtaque;

/**
 * Soma ao dano de um ataque todos os bônus concedidos por conjuração: os
 * ativos por Rodada/Manutenção e o pendente de uso único, que é consumido.
 *
 * Cada bônus é rolado e anunciado separadamente para o jogador conseguir
 * conferir de onde veio cada parcela.
 * @param {Actor} actor Atacante.
 * @param {string} tipoAtaque
 * @returns {Promise<number>} Total a somar ao dano base.
 */
export async function aplicarBonusDeDano(actor, tipoAtaque) {
  const bonus = magiasAtivasComEfeito(actor, "bonusDano")
    .filter((item) => combinaTipo(item.system.bonusTipoAtaque, tipoAtaque))
    .map((item) => ({ nome: item.name, formula: item.system.dano }));

  const pendente = actor.getFlag("odrite", "bonusDanoPendente");
  if (pendente && combinaTipo(pendente.tipoAtaque, tipoAtaque)) {
    bonus.push(pendente);
    await actor.unsetFlag("odrite", "bonusDanoPendente");
  }

  let total = 0;
  for (const b of bonus) {
    const valor = await rolarValor(b.formula, actor, {
      rotulo: game.i18n.format("ODRITE.Efeito.BonusDanoRotulo", { magia: b.nome })
    });
    total += b.invertido ? -valor : valor;
  }
  return total;
}

/**
 * Represália (Barreira Defletora): quanto de um golpe corpo a corpo a barreira
 * anula. Quem aplica a devolução é `combate.mjs`, para todo dano continuar
 * passando pelo mesmo caminho.
 *
 * O texto diz "anula d4 pontos de dano e devolve esse dano" — o valor
 * devolvido é o que foi de fato anulado, então um golpe de 2 pontos não vira
 * uma resposta de 4.
 * @returns {Promise<number>} Quanto foi anulado (0 se não há barreira ativa).
 */
export async function calcularRepresalia({ atacante, alvo, dano, tipoAtaque }) {
  if (tipoAtaque !== "corpoACorpo" || dano <= 0) return 0;

  const barreira = magiasAtivasComEfeito(alvo, "represalia")[0];
  if (!barreira) return 0;

  const anulado = Math.min(
    dano,
    await rolarValor(barreira.system.dano, alvo, {
      rotulo: game.i18n.format("ODRITE.Efeito.RepresaliaRotulo", { magia: barreira.name })
    })
  );
  if (anulado <= 0) return 0;

  await ChatMessage.create({
    content: `<p>${game.i18n.format("ODRITE.Efeito.RepresaliaAplicada", {
      alvo: alvo.name, magia: barreira.name, anulado, atacante: atacante.name
    })}</p>`,
    speaker: ChatMessage.getSpeaker({ actor: alvo })
  });

  return anulado;
}

/**
 * Auras de dano por turno (Chamado da Matilha).
 *
 * A regra depende de adjacência, que o sistema não tem como conferir: não há
 * lógica de posição em lugar nenhum e inferir do canvas erraria sempre que o
 * mestre estivesse jogando na imaginação. Então o efeito vira um lembrete com
 * botão — quem decide se há adjacência é o mestre, e o dano é automático
 * a partir daí.
 * @param {Combat} combat
 * @param {Combatant} iniciando Combatente cujo turno está começando.
 */
export async function postarPromptAuras(combat, iniciando) {
  const vitima = iniciando?.actor;
  if (!vitima) return;

  for (const outro of combat.combatants) {
    if (outro.id === iniciando.id) continue;

    const dono = outro.actor;
    for (const magia of magiasAtivasComEfeito(dono, "auraTurno")) {
      const content = await foundry.applications.handlebars.renderTemplate(AURA_TEMPLATE, {
        conjurador: dono.name,
        magia: magia.name,
        vitima: vitima.name
      });
      await ChatMessage.create({
        content,
        whisper: game.users.filter((u) => u.isGM).map((u) => u.id),
        flags: { odrite: { auraPendente: {
          conjuradorUuid: dono.uuid, vitimaUuid: vitima.uuid, itemId: magia.id
        } } }
      });
    }
  }
}

/**
 * Clique em "Aplicar" no lembrete de aura: rola a fórmula e tira a Vitalidade
 * da vítima.
 * @param {ChatMessage} mensagem
 */
export async function resolverAura(mensagem) {
  const pendente = mensagem.getFlag("odrite", "auraPendente");
  if (!pendente) return;

  const conjurador = fromUuidSync(pendente.conjuradorUuid);
  const vitima = fromUuidSync(pendente.vitimaUuid);
  const magia = conjurador?.items.get(pendente.itemId);
  if (!vitima || !magia) return;

  const dano = await rolarValor(magia.system.dano, conjurador, {
    rotulo: game.i18n.format("ODRITE.Efeito.AuraRotulo", { magia: magia.name })
  });
  await vitima.update({
    "system.vitalidade.value": Math.max(0, vitima.system.vitalidade.value - dano)
  });

  return mensagem.update({
    content: `<div class="odrite chat-card"><p>${game.i18n.format("ODRITE.Efeito.AuraAplicada", {
      vitima: vitima.name, magia: magia.name, dano
    })}</p></div>`,
    "flags.odrite.auraPendente.resolvida": true
  });
}
