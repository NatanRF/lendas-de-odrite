/**
 * Sincroniza itens já embutidos em fichas com os valores do compêndio.
 *
 * Um item copiado para um ator é um documento independente: mudar o compêndio
 * depois não altera a cópia. Vários campos mecânicos foram acrescentados ao
 * conteúdo depois que as fichas já existiam — o Dano das conjurações, a função
 * dos elixires e a potência dos kits — e sem esta sincronização as cópias
 * antigas continuam inertes.
 *
 * A migração é conservadora de propósito: só preenche campo que ainda está no
 * padrão antigo. Um item que o mestre ajustou à mão fica intacto.
 */

// Subir este número faz a migração rodar de novo em mundos já atualizados.
const VERSAO_CONTEUDO = 3;

const vazio = (v) => v === undefined || v === null || v === "" || v === "0" || v === 0;

/**
 * Regras por tipo de item: de qual compêndio vem a referência e quais campos
 * podem ser preenchidos.
 *
 * Cada entrada de `campos` recebe (atual, referencia) e devolve o objeto de
 * atualização, ou null quando não há nada a fazer.
 */
const REGRAS = {
  magia: {
    pack: "odrite.conjuracoes",
    campos: [
      // Dano e cura: só o que está zerado, para não desfazer ajuste manual.
      (a, r) => (vazio(a.dano) && !vazio(r.dano) ? { "system.dano": r.dano } : null),
      (a, r) => (vazio(a.cura) && !vazio(r.cura) ? { "system.cura": r.cura } : null),
      // "direto" é o padrão herdado de quem nunca teve o campo de efeito.
      (a, r) => {
        if ((a.efeito ?? "direto") !== "direto") return null;
        if (!r.efeito || r.efeito === "direto") return null;
        const up = { "system.efeito": r.efeito };
        if (r.atributoResistencia) up["system.atributoResistencia"] = r.atributoResistencia;
        if (r.bonusTipoAtaque) up["system.bonusTipoAtaque"] = r.bonusTipoAtaque;
        return up;
      },
      // Preset visual: vazio é o padrão de quem nunca teve o campo.
      (a, r) => (!a.animacao && r.animacao ? { "system.animacao": r.animacao } : null)
    ]
  },

  item: {
    pack: "odrite.itens",
    campos: [
      // Função define elixir/kit/munição; a potência vem junto com ela.
      (a, r) => {
        if (a.funcao || !r.funcao) return null;
        const up = { "system.funcao": r.funcao };
        if (r.potencia) up["system.potencia"] = r.potencia;
        return up;
      },
      // Função certa mas potência zerada (kits criados antes do campo).
      (a, r) => (a.funcao && a.funcao === r.funcao && !a.potencia && r.potencia
        ? { "system.potencia": r.potencia } : null)
    ]
  },

  habilidade: {
    pack: "odrite.habilidades",
    campos: [
      (a, r) => (!a.bonusAcertoValor && r.bonusAcertoValor
        ? { "system.bonusAcertoValor": r.bonusAcertoValor } : null)
    ]
  }
};

/** Descrição vazia pode ser preenchida sem risco: não havia nada para perder. */
const descricaoDefasada = (a, r) =>
  !String(a.descricao ?? "").trim() && String(r.descricao ?? "").trim()
    ? { "system.descricao": r.descricao } : null;

/** Todos os atores editáveis: os do mundo e os de tokens não vinculados. */
function atoresDoMundo() {
  const atores = [...game.actors];
  for (const scene of game.scenes) {
    for (const token of scene.tokens) {
      if (!token.actorLink && token.actor) atores.push(token.actor);
    }
  }
  return atores;
}

/**
 * Roda a sincronização.
 * @param {object} [opcoes]
 * @param {boolean} [opcoes.simular] Só relata, sem gravar nada.
 * @returns {Promise<{atores: number, itens: number, detalhes: string[]}>}
 */
export async function migrarConteudo({ simular = false } = {}) {
  // Uma leitura por compêndio, reaproveitada em todos os atores.
  const referencias = {};
  for (const [tipo, regra] of Object.entries(REGRAS)) {
    const pack = game.packs.get(regra.pack);
    if (!pack) {
      ui.notifications.warn(game.i18n.format("ODRITE.Migracao.SemCompendio", { pack: regra.pack }));
      continue;
    }
    referencias[tipo] = new Map((await pack.getDocuments()).map((d) => [d.name, d.system]));
  }

  const detalhes = [];
  let atoresTocados = 0;
  let itensTocados = 0;

  for (const actor of atoresDoMundo()) {
    const updates = [];

    for (const item of actor.items) {
      const regra = REGRAS[item.type];
      const ref = referencias[item.type]?.get(item.name);
      if (!regra || !ref) continue;

      const update = {};
      for (const campo of [...regra.campos, descricaoDefasada]) {
        Object.assign(update, campo(item.system, ref) ?? {});
      }
      if (!Object.keys(update).length) continue;

      updates.push({ _id: item.id, ...update });
      detalhes.push(`${actor.name} — ${item.name}: ${Object.keys(update).join(", ")}`);
    }

    if (!updates.length) continue;
    atoresTocados += 1;
    itensTocados += updates.length;
    if (!simular) await actor.updateEmbeddedDocuments("Item", updates);
  }

  return { atores: atoresTocados, itens: itensTocados, detalhes };
}

Hooks.once("init", () => {
  game.settings.register("odrite", "versaoConteudo", {
    scope: "world",
    config: false,
    type: Number,
    default: 0
  });
});

Hooks.once("ready", async () => {
  // Só o mestre migra: os jogadores não têm permissão de escrita nas outras
  // fichas e duas execuções simultâneas brigariam pelo mesmo documento.
  if (!game.user.isGM) return;

  game.odrite.migrarConteudo = migrarConteudo;

  if (game.settings.get("odrite", "versaoConteudo") >= VERSAO_CONTEUDO) return;

  const { atores, itens, detalhes } = await migrarConteudo();
  await game.settings.set("odrite", "versaoConteudo", VERSAO_CONTEUDO);

  if (!itens) return;

  console.log("Lendas de Odrite | Conteúdo sincronizado:", detalhes);
  ChatMessage.create({
    content: `<p>${game.i18n.format("ODRITE.Migracao.Concluida", { itens, atores })}</p>`,
    whisper: game.users.filter((u) => u.isGM).map((u) => u.id)
  });
});
