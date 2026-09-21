import { ODRITE } from "../config.mjs";

/**
 * Projéteis são comprados como itens, mas jogados como estoque. Ao entrar na
 * mochila, a pilha despeja sua quantidade no contador do tipo correspondente
 * e some — assim a loja e o inventário funcionam normalmente sem criar duas
 * contagens da mesma munição.
 *
 * O excedente que não couber na aljava permanece no item, para o jogador ver
 * o que sobrou em vez de perder a compra em silêncio.
 */
Hooks.on("createItem", async (item, options, userId) => {
  if (game.user.id !== userId) return;

  const actor = item.parent;
  if (actor?.type !== "character") return;
  if (item.type !== "item" || item.system.funcao !== "municao") return;

  const tipo = item.system.tipoMunicao;
  if (!tipo || !(tipo in ODRITE.tiposMunicao)) return;

  const municao = actor.system.recursos.municao;
  const espaco = Math.max(0, municao.max - municao.total);
  const transferido = Math.min(item.system.quantidade ?? 0, espaco);

  if (transferido <= 0) {
    return ui.notifications.warn(game.i18n.localize("ODRITE.Aviso.AljavaCheia"));
  }

  await actor.update({ [`system.recursos.municao.${tipo}`]: municao[tipo] + transferido });

  const sobra = (item.system.quantidade ?? 0) - transferido;
  if (sobra > 0) await item.update({ "system.quantidade": sobra });
  else await item.delete();

  return ChatMessage.create({
    content: `<p>${game.i18n.format("ODRITE.Municao.Guardada", {
      nome: actor.name,
      quantidade: transferido,
      municao: game.i18n.localize(ODRITE.tiposMunicao[tipo]),
      sobra
    })}</p>`,
    speaker: ChatMessage.getSpeaker({ actor })
  });
});
