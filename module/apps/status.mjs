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

/**
 * Só os efeitos que este sistema gerencia; o resto fica intocado. A lista por
 * estado existe para achar ícones repetidos, que fichas antigas podem ter.
 * @returns {Map<string, ActiveEffect[]>}
 */
function efeitosGerenciados(actor) {
  const nossos = new Map();
  for (const efeito of actor.effects) {
    for (const status of efeito.statuses) {
      if (!ODRITE.statusEffects.some((s) => s.id === status)) continue;
      nossos.set(status, [...(nossos.get(status) ?? []), efeito]);
    }
  }
  return nossos;
}

/**
 * Os hooks chegam a todos os clientes, e cada dono do ator criaria o próprio
 * ícone. Só um escreve: o mestre ativo ou, sem mestre, quem fez a mudança.
 */
function cabeAMim(userId) {
  const mestre = game.users.activeGM;
  return mestre ? mestre.isSelf : userId === game.userId;
}

// Sincronias em andamento, por ator.
const filas = new Map();

/**
 * Enfileira a sincronia de um ator. Duas mudanças seguidas rodando ao mesmo
 * tempo leriam a ficha antes de qualquer uma gravar, e as duas criariam (ou
 * apagariam) o mesmo ícone.
 * @param {Actor} actor
 * @param {string} userId Quem fez a mudança.
 */
function agendarSincronia(actor, userId) {
  if (!cabeAMim(userId)) return;

  const fila = (filas.get(actor.uuid) ?? Promise.resolve())
    .then(() => sincronizarStatus(actor))
    .catch((erro) => console.error(`Lendas de Odrite | Ícones de estado de ${actor.name}:`, erro))
    .finally(() => {
      if (filas.get(actor.uuid) === fila) filas.delete(actor.uuid);
    });
  filas.set(actor.uuid, fila);
}

/**
 * Reconcilia os ActiveEffects do ator com o estado do sistema. Chame só por
 * `agendarSincronia`.
 * @param {Actor} actor
 */
async function sincronizarStatus(actor) {
  if (!actor.isOwner) return;

  const desejados = statusDesejados(actor);
  const atuais = efeitosGerenciados(actor);

  const criar = [...desejados]
    .filter((id) => !atuais.has(id))
    .map((id) => {
      const def = ODRITE.statusEffects.find((s) => s.id === id);
      return { name: game.i18n.localize(def.name), img: def.img, statuses: [id] };
    });

  // De um estado que vale fica um ícone só; de um que não vale, nenhum.
  const apagar = [...atuais.entries()]
    .flatMap(([id, efeitos]) => (desejados.has(id) ? efeitos.slice(1) : efeitos))
    .map((efeito) => efeito.id);

  if (criar.length) await actor.createEmbeddedDocuments("ActiveEffect", criar);
  if (apagar.length) await actor.deleteEmbeddedDocuments("ActiveEffect", apagar);
}

// Condições são Itens: qualquer mexida numa delas pode mudar os ícones.
for (const hook of ["createItem", "deleteItem", "updateItem"]) {
  // O autor da mudança é sempre o último argumento; updateItem tem um a mais.
  Hooks.on(hook, (item, ...args) => {
    if (item.type === "condicao" && item.parent) agendarSincronia(item.parent, args.at(-1));
  });
}

// Morto e inconsciente vêm do próprio ator — inconsciente é derivado da
// Vitalidade, então qualquer dano ou cura pode acendê-lo ou apagá-lo.
Hooks.on("updateActor", (actor, changes, options, userId) => {
  const mexeu = changes.system?.morto !== undefined || changes.system?.vitalidade !== undefined;
  if (mexeu) agendarSincronia(actor, userId);
});
