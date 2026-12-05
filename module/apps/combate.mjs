import { aplicarDanoPendente, gravarDefesa } from "../helpers/combate.mjs";
import { processarFimTurno, processarInicioTurno } from "../helpers/turno.mjs";
import { resolverAura } from "../helpers/efeitos-magia.mjs";
import { viradaGravada } from "../helpers/combatentes.mjs";

CONFIG.queries["odrite.gravarDefesa"] = gravarDefesa;

Hooks.on("createChatMessage", (mensagem) => {
  // Com dois mestres conectados, o dano entraria uma vez por mestre.
  if (!game.user.isActiveGM) return;
  if (!mensagem.getFlag("odrite", "danoPendente")) return;
  aplicarDanoPendente(mensagem);
});

/**
 * Dentro dos hooks de virada, o documento ainda não refletiu a mudança:
 * `combat.combatant` é o combatente cujo turno está TERMINANDO e
 * `combat.turns[updateData.turn]` é o que está COMEÇANDO.
 *
 * `combat.previous` não serve aqui — ele guarda o estado anterior à
 * atualização passada, ficando um turno inteiro atrasado.
 */
function combatentesDaVirada(combat, updateData) {
  return { encerrando: combat.combatant ?? null, iniciando: combat.turns[updateData?.turn ?? 0] ?? null };
}

/**
 * Propriedade Atrasar: quem foi atingido passa o próximo turno sem Movimentar.
 * A rodada gravada é o que a barra de ações confere, e vence sozinha.
 */
async function cobrarAtraso(combat, combatant) {
  if (!combatant?.getFlag("odrite", "atrasado")) return;

  await combatant.update({
    "flags.odrite.atrasado": false,
    "flags.odrite.semMovimentarNaRodada": combat.round
  });
  ChatMessage.create({
    content: `<p>${game.i18n.format("ODRITE.Combate.AtrasadoAviso", { alvo: combatant.actor?.name ?? combatant.name })}</p>`
  });
}

Hooks.on("combatTurn", async (combat, updateData, updateOptions) => {
  if (!game.user.isGM) return;

  const { encerrando, iniciando: atual } = combatentesDaVirada(combat, updateData);
  await viradaGravada(combat);
  if (encerrando) await processarFimTurno(encerrando);

  await cobrarAtraso(combat, atual);
  if (atual) await processarInicioTurno(atual);
});

// combatTurn, combatRound e combatStart são mutuamente exclusivos no Foundry:
// a virada de rodada dispara só combatRound, e o início do combate só
// combatStart. Os dois precisam cobrir o mesmo par fim/início de turno.
Hooks.on("combatStart", async (combat, updateData) => {
  if (!game.user.isGM) return;
  const primeiro = combat.turns[updateData?.turn ?? 0];
  if (primeiro) await processarInicioTurno(primeiro);
});

Hooks.on("combatRound", async (combat, updateData) => {
  if (!game.user.isGM) return;

  const { encerrando, iniciando } = combatentesDaVirada(combat, updateData);
  const gravada = viradaGravada(combat);
  if (encerrando) await processarFimTurno(encerrando);
  await gravada;
  await cobrarAtraso(combat, iniciando);
  if (iniciando) await processarInicioTurno(iniciando);
});

Hooks.on("renderChatMessageHTML", (mensagem, html) => {
  // Lembrete de aura: só o mestre decide se houve adjacência, então só ele
  // recebe e aciona o botão.
  const aura = mensagem.getFlag("odrite", "auraPendente");
  if (aura && !aura.resolvida) {
    for (const botao of html.querySelectorAll('[data-action="aplicar-aura"]')) {
      if (botao.dataset.wired) continue;
      botao.dataset.wired = "true";

      if (!game.user.isGM) {
        botao.disabled = true;
        continue;
      }
      botao.addEventListener("click", () => {
        botao.disabled = true;
        resolverAura(mensagem);
      });
    }
  }
});
