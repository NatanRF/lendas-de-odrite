import { ODRITE } from "../config.mjs";
import { registrarUsoManobra } from "./combate.mjs";
import { condicaoNomeada, removerCondicaoNomeada } from "./condicoes.mjs";

/** Se o item tem efeito automático ao ser consumido. */
export function ehConsumivel(item) {
  return item?.type === "item" && !!ODRITE.consumiveis[item.system.funcao];
}

/**
 * Restaura Vitalidade respeitando o teto efetivo, que pode estar reduzido por
 * Ferimento Permanente.
 * @returns {Promise<number>} Quanto foi de fato recuperado.
 */
async function restaurarVitalidade(actor, quantidade) {
  const teto = actor.system.vitalidade.maxEfetivo ?? actor.system.vitalidade.max;
  const antes = actor.system.vitalidade.value;
  const depois = Math.min(teto, antes + quantidade);
  if (depois !== antes) await actor.update({ "system.vitalidade.value": depois });
  return depois - antes;
}

/**
 * Aplica o efeito e devolve a frase para o chat, ou null quando o consumo não
 * deve acontecer (ex: Antídoto sem veneno para curar).
 * @returns {Promise<string|null>}
 */
async function aplicarEfeito(actor, item) {
  const potencia = item.system.potencia ?? 0;

  switch (item.system.funcao) {
    case "elixirVitalidade": {
      const recuperado = await restaurarVitalidade(actor, potencia);
      return game.i18n.format("ODRITE.Consumivel.UsouVitalidade", {
        nome: actor.name,
        item: item.name,
        valor: recuperado,
        atual: actor.system.vitalidade.value,
        teto: actor.system.vitalidade.maxEfetivo ?? actor.system.vitalidade.max
      });
    }

    case "elixirVigor": {
      const antes = actor.system.fadiga.value;
      const depois = Math.max(0, antes - potencia);
      if (depois !== antes) await actor.update({ "system.fadiga.value": depois });
      return game.i18n.format("ODRITE.Consumivel.UsouVigor", {
        nome: actor.name, item: item.name, valor: antes - depois, atual: depois
      });
    }

    case "antidoto": {
      // Sem veneno não há o que anular: melhor avisar do que gastar o frasco.
      if (!condicaoNomeada(actor, "envenenado")) {
        ui.notifications.warn(game.i18n.format("ODRITE.Consumivel.SemVeneno", { nome: actor.name }));
        return null;
      }
      await removerCondicaoNomeada(actor, "envenenado");
      return game.i18n.format("ODRITE.Consumivel.UsouAntidoto", { nome: actor.name, item: item.name });
    }

    default:
      return null;
  }
}

/**
 * Manobra "Usar Consumíveis": aplica o efeito do item e gasta uma unidade.
 *
 * Custa uma Manobra de Combate, mas nunca Fadiga por repetição — a regra é
 * explícita nisso, e `registrarUsoManobra` trata o tipo "consumir" como
 * isento.
 * @param {Actor} actor
 * @param {Item} item
 */
export async function usarConsumivel(actor, item) {
  if (!ehConsumivel(item)) return;

  if ((item.system.quantidade ?? 0) <= 0) {
    return ui.notifications.warn(game.i18n.format("ODRITE.Consumivel.Esgotado", { item: item.name }));
  }

  const texto = await aplicarEfeito(actor, item);
  if (texto === null) return;

  await registrarUsoManobra(actor, "consumir");

  // Guardar nome e id antes: a última unidade apaga o item, e depois disso o
  // documento não pode mais ser lido.
  const restante = item.system.quantidade - 1;
  if (restante > 0) await item.update({ "system.quantidade": restante });
  else await item.delete();

  return ChatMessage.create({
    content: `<p>${texto}</p>`,
    speaker: ChatMessage.getSpeaker({ actor })
  });
}
