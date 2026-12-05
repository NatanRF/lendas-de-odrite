/**
 * Resolução de combatente a partir de um ator.
 *
 * Vive num módulo próprio porque dice.mjs, combate.mjs e conjuracao.mjs
 * precisam dela e combate.mjs já importa de dice.mjs — pôr aqui evita o ciclo.
 */

/**
 * Todos os combatentes que este ator pode representar no combate em andamento.
 *
 * Um token não vinculado gera um ator sintético próprio, e esse ator conhece o
 * próprio token: aí a resposta é exata. Já o ator do diretório é apontado por
 * **todas** as cópias ao mesmo tempo, e não há como saber qual delas o usuário
 * quis — por isso devolve a lista inteira em vez de escolher sozinho.
 *
 * @param {Actor} actor
 * @returns {Combatant[]}
 */
export function combatentesDoAtor(actor) {
  const combate = game.combat;
  if (!combate || !actor) return [];

  const tokenId = actor.token?.id;
  if (tokenId) {
    const porToken = combate.combatants.find((c) => c.tokenId === tokenId);
    return porToken ? [porToken] : [];
  }

  return combate.combatants.filter((c) => c.actorId === actor.id);
}

/**
 * O combatente que representa este ator, ou null quando não dá para saber.
 *
 * Com várias cópias não vinculadas do mesmo inimigo em cena, casar por
 * `actorId` devolvia sempre a primeira da lista: o terceiro goblin era barrado
 * pelas Manobras gastas pelo primeiro, mesmo com o contador dele cheio. E
 * `getActiveTokens` não resolve, porque token não vinculado não conta como
 * token ativo do ator do diretório.
 *
 * Na ambiguidade o desempate é pelo que o usuário tem em mãos: o token
 * selecionado no canvas e, na falta dele, o combatente do turno atual. Sem
 * nenhum dos dois devolve null — melhor nenhum combatente do que o errado,
 * porque o errado cobra Manobra de quem não agiu.
 *
 * @param {Actor} actor
 * @returns {Combatant|null}
 */
export function combatantDoAtor(actor) {
  const candidatos = combatentesDoAtor(actor);
  if (candidatos.length <= 1) return candidatos[0] ?? null;

  const controlados = canvas?.tokens?.controlled ?? [];
  const porSelecao = candidatos.find((c) => controlados.some((t) => t.id === c.tokenId));
  if (porSelecao) return porSelecao;

  const doTurno = candidatos.find((c) => c.id === game.combat?.combatant?.id);
  if (doTurno) return doTurno;

  return null;
}

/**
 * Se o ator tem mais de uma cópia em combate e nada permitiu desempatar.
 * Quem for cobrar Manobra precisa avisar em vez de agir na cópia errada.
 * @param {Actor} actor
 * @returns {boolean}
 */
export function combatenteIndefinido(actor) {
  return combatentesDoAtor(actor).length > 1 && combatantDoAtor(actor) === null;
}

/**
 * Espera a virada de turno ou rodada em andamento terminar de ser gravada.
 *
 * Os hooks combatTurn e combatRound disparam antes da gravação, e todo update
 * de combatente leva junto a posição da vez no momento do pedido. Gravar um
 * combatente ali dentro devolve a vez a quem acabou de jogar. Chame de forma
 * síncrona no começo do hook e aguarde o resultado antes de escrever.
 * @param {Combat} combate
 * @returns {Promise<void>}
 */
export function viradaGravada(combate) {
  return new Promise((resolver) => {
    const id = Hooks.on("updateCombat", (atualizado) => {
      if (atualizado.id !== combate.id) return;
      Hooks.off("updateCombat", id);
      resolver();
    });
  });
}
