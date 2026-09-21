import { ODRITE } from "../config.mjs";
import { condicaoNomeada } from "../helpers/condicoes.mjs";

/**
 * Mantém os ícones de estado do token em sincronia com o estado real do ator.
 *
 * O HUD do Foundry desenha ícones a partir de ActiveEffects, mas quem manda no
 * sistema são os Itens do tipo `condicao` e `system.morto`. Em vez de aceitar
 * duas verdades, os ActiveEffects são derivados: esta função olha o estado e
 * cria ou apaga o que for preciso para o token refletir a ficha.
 *
 * O caminho contrário — clicar no HUD — é tratado pelo `toggleStatusEffect` do
 * ator, que mexe na condição de verdade e deixa a sincronia acontecer aqui.
 */

/** Estados que o ator deveria estar exibindo agora. */
function statusDesejados(actor) {
  const desejados = new Set();

  for (const chave of Object.keys(ODRITE.condicoesNomeadas)) {
    if (condicaoNomeada(actor, chave)) desejados.add(chave);
  }

  // Morto e inconsciente são exclusivos: quem morreu não está desmaiado.
  if (actor.system?.morto) desejados.add("morto");
  else if (actor.system?.inconsciente) desejados.add("inconsciente");

  return desejados;
}

/** Só os efeitos que este sistema gerencia; o resto fica intocado. */
function efeitosGerenciados(actor) {
  const nossos = new Map();
  for (const efeito of actor.effects) {
    for (const status of efeito.statuses) {
      if (ODRITE.statusEffects.some((s) => s.id === status)) nossos.set(status, efeito);
    }
  }
  return nossos;
}

/**
 * Reconcilia os ActiveEffects do ator com o estado do sistema.
 * @param {Actor} actor
 */
export async function sincronizarStatus(actor) {
  if (!actor?.isOwner) return;

  const desejados = statusDesejados(actor);
  const atuais = efeitosGerenciados(actor);

  const criar = [...desejados]
    .filter((id) => !atuais.has(id))
    .map((id) => {
      const def = ODRITE.statusEffects.find((s) => s.id === id);
      return { name: game.i18n.localize(def.name), img: def.img, statuses: [id] };
    });

  const apagar = [...atuais.entries()]
    .filter(([id]) => !desejados.has(id))
    .map(([, efeito]) => efeito.id);

  if (criar.length) await actor.createEmbeddedDocuments("ActiveEffect", criar);
  if (apagar.length) await actor.deleteEmbeddedDocuments("ActiveEffect", apagar);
}

// Condições são Itens: qualquer mexida numa delas pode mudar os ícones.
for (const hook of ["createItem", "deleteItem", "updateItem"]) {
  Hooks.on(hook, (item) => {
    if (item.type === "condicao" && item.parent) sincronizarStatus(item.parent);
  });
}

// Morto e inconsciente vêm do próprio ator — inconsciente é derivado da
// Vitalidade, então qualquer dano ou cura pode acendê-lo ou apagá-lo.
Hooks.on("updateActor", (actor, changes) => {
  const mexeu = changes.system?.morto !== undefined || changes.system?.vitalidade !== undefined;
  if (mexeu) sincronizarStatus(actor);
});
