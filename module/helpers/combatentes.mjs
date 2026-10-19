/**
 * Resolução de combatente a partir de um ator.
 *
 * Vive num módulo próprio porque dice.mjs, combate.mjs e conjuracao.mjs
 * precisam dela e combate.mjs já importa de dice.mjs — pôr aqui evita o ciclo.
 */

/**
 * Encontra o combatente que representa este ator no combate em andamento.
 *
 * Casar por `actorId` não serve quando o mestre arrasta várias cópias do mesmo
 * inimigo do compêndio para a cena: tokens não vinculados geram atores
 * sintéticos que **compartilham o id da ficha de origem**, então todas as
 * cópias encontrariam o mesmo combatente — o primeiro da lista. Na prática o
 * terceiro goblin herdava as Manobras já gastas pelo primeiro e era barrado
 * mesmo com o contador dele mostrando três disponíveis.
 *
 * O token é o que individualiza, então ele vem primeiro. O `actorId` fica como
 * segunda tentativa, para ator vinculado e para quem é chamado fora de cena.
 *
 * @param {Actor} actor
 * @returns {Combatant|null}
 */
export function combatantDoAtor(actor) {
  const combate = game.combat;
  if (!combate || !actor) return null;

  // `actor.token` existe no ator sintético de um token não vinculado.
  // Para um ator do diretório, busca o token dele na cena do combate.
  const tokenId = actor.token?.id
    ?? actor.getActiveTokens?.(false, true)?.find((t) => t.parent?.id === combate.scene?.id)?.id;

  if (tokenId) {
    const porToken = combate.combatants.find((c) => c.tokenId === tokenId);
    if (porToken) return porToken;
  }

  return combate.combatants.find((c) => c.actorId === actor.id) ?? null;
}
