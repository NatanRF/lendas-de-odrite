/**
 * O Foundry dispara os hooks de turno e de rodada só na tela de quem avançou o
 * combate, e as regras do sistema (repor Manobras, Sangramento, Rolagem de
 * Morte, prazo de condições) rodam só na do mestre. Um jogador que encerrasse o
 * próprio turno pularia tudo isso.
 *
 * Por isso o jogador não avança o combate: ele marca o próprio combatente, e o
 * mestre ativo avança por ele.
 */
export default class OdriteCombat extends Combat {
  /** @override */
  async nextTurn() {
    if (game.user.isGM) return super.nextTurn();

    if (!this.combatant?.isOwner) return this;
    if (!game.users.activeGM) {
      ui.notifications.warn(game.i18n.localize("ODRITE.Aviso.SemMestreTurno"));
      return this;
    }

    await this.combatant.setFlag("odrite", "encerrarTurno", true);
    return this;
  }
}

Hooks.on("updateCombatant", async (combatant, changes) => {
  if (changes.flags?.odrite?.encerrarTurno !== true || !game.user.isActiveGM) return;

  await combatant.unsetFlag("odrite", "encerrarTurno");

  // O pedido só vale para quem está na vez: um segundo clique que chegue
  // atrasado não pode encerrar o turno do próximo.
  const combate = combatant.parent;
  if (combate?.started && combate.combatant?.id === combatant.id) await combate.nextTurn();
});
