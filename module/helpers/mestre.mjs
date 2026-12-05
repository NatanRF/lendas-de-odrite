/**
 * Gravações em quem não é seu.
 *
 * O golpe se resolve na tela de quem atacou, mas o Foundry não deixa um jogador
 * alterar a ficha, os itens nem o combatente do inimigo. Estas funções gravam
 * direto quando há permissão e, quando não há, pedem ao mestre ativo.
 */

// O pedido chega ao mestre sem confirmação na tela, então só passa o que um
// ataque ou conjuração de fato altera no alvo.
const CAMPOS_PERMITIDOS = {
  Actor: ["system.vitalidade.value", "system.macula", "flags.odrite.sucessoAutomaticoProximoTeste"],
  Combatant: [
    "flags.odrite.debilitado",
    "flags.odrite.atrasado",
    "flags.odrite.manobrasUsadas",
    "flags.odrite.manobrasPerdidas",
    "flags.odrite.desestabilizado"
  ],
  Item: ["system.durabilidade.value", "system.intensidade"]
};

async function atenderPedido({ uuid, mudancas, condicao }) {
  const documento = await fromUuid(uuid);
  if (!documento) return false;

  if (condicao) {
    if (documento.documentName !== "Actor" || condicao.type !== "condicao") return false;
    await documento.createEmbeddedDocuments("Item", [condicao]);
    return true;
  }

  const permitidos = CAMPOS_PERMITIDOS[documento.documentName] ?? [];
  const campos = Object.keys(foundry.utils.flattenObject(mudancas ?? {}));
  if (!campos.length || !campos.every((campo) => permitidos.includes(campo))) return false;

  await documento.update(mudancas);
  return true;
}

/**
 * Uma recusa avisa mas não lança erro: o efeito que faltou não pode derrubar o
 * resto do ataque, como o dano que ainda vai ser aplicado.
 */
async function pedirAoMestre(pedido) {
  try {
    const mestre = game.users.activeGM;
    if (mestre && await mestre.query("odrite.gravarNoAlvo", pedido, { timeout: 10000 })) return;
    console.warn("Lendas de Odrite | Gravação no alvo não atendida:", pedido);
  } catch (erro) {
    console.error("Lendas de Odrite | Gravação no alvo falhou:", erro);
  }
  ui.notifications.warn(game.i18n.localize("ODRITE.Aviso.SemMestreEfeito"));
}

/**
 * @param {Document} documento Ator, item ou combatente.
 * @param {object} mudancas Campos no formato "system.vitalidade.value".
 */
export async function gravar(documento, mudancas) {
  if (documento.isOwner) await documento.update(mudancas);
  else await pedirAoMestre({ uuid: documento.uuid, mudancas });
}

/**
 * @param {Actor} actor
 * @param {object} condicao Dados de um Item do tipo "condicao".
 */
export async function criarCondicao(actor, condicao) {
  if (actor.isOwner) await actor.createEmbeddedDocuments("Item", [condicao]);
  else await pedirAoMestre({ uuid: actor.uuid, condicao });
}

CONFIG.queries["odrite.gravarNoAlvo"] = atenderPedido;
