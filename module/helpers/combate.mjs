import { ODRITE } from "../config.mjs";
import { rolarTesteRollUnder } from "./dice.mjs";
import { combatantDoAtor, combatenteIndefinido } from "./combatentes.mjs";
import {
  aplicarCondicaoNomeada,
  coletarModificadores,
  condicaoNomeada,
  removerCondicaoNomeada,
  temCondicao
} from "./condicoes.mjs";
import { ganharPontoMacula } from "./macula.mjs";
import { gravar } from "./mestre.mjs";
import { calcularRepresalia } from "./efeitos-magia.mjs";
import { calcularTrocaDeMao, estaEmpunhado } from "./maos.mjs";

const CATEGORIAS_ARMAS_LEVES = ["Adagas", "Bastões", "Arcos", "Bestas"];
// "qualquer" é o gasto avulso: dois seguidos não são a mesma manobra repetida.
const MANOBRAS_SEM_FADIGA_REPETICAO = ["conjurar", "consumir", "qualquer"];
const DEFESA_TEMPLATE = "systems/odrite/templates/chat/defesa-prompt.hbs";

const MUTILACOES = ["traumaColuna", "maoDecepada", "bracoDecepado", "peDecepado"];

const MUTILACAO_LABELS = {
  traumaColuna: "ODRITE.Mutilacao.TraumaColuna",
  maoDecepada: "ODRITE.Mutilacao.MaoDecepada",
  bracoDecepado: "ODRITE.Mutilacao.BracoDecepado",
  peDecepado: "ODRITE.Mutilacao.PeDecepado"
};

const ATRIBUTO_POR_RESULTADO_FERIMENTO = {
  2: "forca",
  3: "agilidade",
  4: "resistencia",
  5: "mente",
  6: "influencia",
  7: "sentidos"
};

const LABEL_TIPO_ITEM = { arma: "ODRITE.Arma", armadura: "ODRITE.Armadura", escudo: "ODRITE.Escudo" };

function normalizarPropriedade(texto) {
  return (texto ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .toLowerCase();
}

/**
 * Lê o alvo atualmente targetado pelo usuário (marcação visual nativa do
 * Foundry). Se nenhum, avisa e retorna null para abortar o ataque.
 */
export function obterAlvo() {
  const alvo = [...game.user.targets][0];
  if (!alvo?.actor) {
    ui.notifications.warn(game.i18n.localize("ODRITE.Aviso.SelecioneAlvo"));
    return null;
  }
  return alvo.actor;
}


/**
 * Porteiro único de qualquer gasto de Manobra de Combate. Um alvo Imobilizado
 * só pode agir para tentar se libertar, um alvo surpreendido por uma Emboscada
 * perde a primeira rodada inteira, e ninguém passa do próprio limite de
 * Manobras por Rodada — a não ser com uma ação livre em saldo.
 *
 * Fora de combate não há orçamento para controlar (nem combatente onde
 * guardá-lo), então só as restrições de condição valem.
 * @param {Actor} actor
 * @param {string} [tipo] Ação pretendida, para conferir o saldo de ações livres.
 * @param {number} [custo] Quantas Manobras a ação consome. Manobras caras
 *   precisam do saldo inteiro disponível, não só de uma sobra.
 * @returns {boolean}
 */
export function podeUsarManobra(actor, tipo = "qualquer", custo = 1) {
  const motivo = motivoSemManobra(actor, tipo, custo);
  if (motivo) ui.notifications.warn(motivo);
  return !motivo;
}

/**
 * O que impede o ator de gastar a Manobra, sem avisar ninguém. A barra de ações
 * usa o mesmo texto para explicar um botão apagado.
 * @returns {string} Vazio quando nada impede.
 */
export function motivoSemManobra(actor, tipo = "qualquer", custo = 1) {
  if (temCondicao(actor, "imobilizado")) {
    return game.i18n.format("ODRITE.Aviso.Imobilizado", { nome: actor.name });
  }

  // Várias cópias da mesma ficha em cena e nada para desempatar: agir aqui
  // cobraria a Manobra da cópia errada, que é o defeito que isto evita.
  if (combatenteIndefinido(actor)) {
    return game.i18n.format("ODRITE.Aviso.CombatenteIndefinido", { nome: actor.name });
  }

  const combatant = combatantDoAtor(actor);

  if (combatant?.getFlag("odrite", "surpreendido")) {
    return game.i18n.format("ODRITE.Aviso.Surpreendido", { nome: actor.name });
  }

  if (combatant) {
    const max = actor.system.manobrasPorRodada ?? 0;
    const usadas = combatant.getFlag("odrite", "manobrasUsadas") ?? 0;

    // Uma habilidade que concede manobra "sem contabilizar em suas Manobras de
    // Combate" ainda pode agir com o orçamento esgotado.
    if (usadas + custo > max && !temAcaoLivreDisponivel(actor, tipo)) {
      return game.i18n.format("ODRITE.Aviso.SemManobras", { nome: actor.name, max });
    }
  }

  return "";
}

/**
 * O que impede uma arma de atacar agora, fora o saldo de Manobras.
 * @param {Actor} actor
 * @param {Item} item
 * @returns {string} Vazio quando a arma está pronta.
 */
export function motivoArmaIndisponivel(actor, item) {
  if (!estaEmpunhado(item)) {
    return game.i18n.format("ODRITE.Aviso.ArmaGuardada", { arma: item.name });
  }

  const tipoMunicao = item.system.tipoMunicao;
  if (tipoMunicao && (actor.system.recursos.municao[tipoMunicao] ?? 0) <= 0) {
    return game.i18n.format("ODRITE.Aviso.SemMunicao", {
      municao: game.i18n.localize(ODRITE.tiposMunicao[tipoMunicao])
    });
  }

  if (item.system.exigeRecarga && !item.system.carregada) {
    return game.i18n.format("ODRITE.Aviso.ArmaDescarregada", { arma: item.name });
  }

  return "";
}

/**
 * Orçamento de ações livres da rodada: habilidades passivas que concedem uma
 * manobra "sem contabilizar em suas Manobras de Combate" somam aqui.
 * @param {Actor} actor
 * @returns {Record<string, number>}
 */
export function orcamentoAcoesLivres(actor) {
  const orcamento = {};
  for (const item of actor.items) {
    if (item.type !== "habilidade" || !item.system.concedeAcaoLivre) continue;
    const tipo = item.system.acaoLivreTipo || "qualquer";
    orcamento[tipo] = (orcamento[tipo] ?? 0) + (item.system.acaoLivrePorRodada ?? 1);
  }
  return orcamento;
}

/**
 * Se há ação livre em saldo para o tipo pedido, sem consumir nada. Serve ao
 * porteiro, que precisa decidir antes de qualquer gasto.
 * @param {Actor} actor
 * @param {string} tipo
 * @returns {boolean}
 */
export function temAcaoLivreDisponivel(actor, tipo = "qualquer") {
  const combatant = combatantDoAtor(actor);
  if (!combatant) return false;

  const orcamento = orcamentoAcoesLivres(actor);
  const usadas = combatant.getFlag("odrite", "acoesLivresUsadas") ?? {};

  return [tipo, "qualquer"].some((chave) => (orcamento[chave] ?? 0) - (usadas[chave] ?? 0) > 0);
}

/**
 * Consome uma ação livre do tipo pedido, se houver saldo. Um saldo declarado
 * como "qualquer" cobre qualquer manobra e só é usado depois do específico.
 * @param {Actor} actor
 * @param {string} tipo
 * @returns {Promise<boolean>} Se a manobra saiu de graça.
 */
export async function consumirAcaoLivre(actor, tipo) {
  const combatant = combatantDoAtor(actor);
  if (!combatant) return false;

  const orcamento = orcamentoAcoesLivres(actor);
  const usadas = combatant.getFlag("odrite", "acoesLivresUsadas") ?? {};

  for (const chave of [tipo, "qualquer"]) {
    const disponivel = (orcamento[chave] ?? 0) - (usadas[chave] ?? 0);
    if (disponivel <= 0) continue;

    await combatant.setFlag("odrite", "acoesLivresUsadas", { ...usadas, [chave]: (usadas[chave] ?? 0) + 1 });
    ChatMessage.create({
      content: `<p>${game.i18n.format("ODRITE.Combate.AcaoLivreUsada", {
        nome: actor.name,
        acao: game.i18n.localize(ODRITE.acoesLivres[tipo] ?? "ODRITE.AcaoLivre.qualquer")
      })}</p>`,
      speaker: ChatMessage.getSpeaker({ actor })
    });
    return true;
  }

  return false;
}

/**
 * Consome 1 Manobra de Combate de um inimigo. Inimigos não têm Fadiga, então
 * `registrarUsoManobra` sai cedo para eles — mas a ficha de inimigo tem
 * Manobras por Rodada e o rastreador mostra os pips, que precisam acompanhar.
 * @param {Actor} actor
 */
export async function consumirManobraInimigo(actor, custo = 1) {
  if (actor.type !== "inimigo") return;

  const combatant = combatantDoAtor(actor);
  if (!combatant) return;

  const usadas = combatant.getFlag("odrite", "manobrasUsadas") ?? 0;
  await combatant.setFlag("odrite", "manobrasUsadas", usadas + custo);
}

export function alvoTemManobraDisponivel(alvoActor) {
  const combatant = combatantDoAtor(alvoActor);
  if (!combatant) return false;
  const max = alvoActor.system.manobrasPorRodada ?? 0;
  const usadas = combatant.getFlag("odrite", "manobrasUsadas") ?? 0;
  return usadas < max;
}

/**
 * De onde sairia uma Manobra tirada do alvo: desta rodada, se ainda lhe resta
 * alguma, ou da próxima.
 * @param {Actor} alvo
 * @returns {"agora"|"proxima"|""} Vazio fora de combate ou sem o que tirar.
 */
export function quandoPerdeManobra(alvo) {
  const combatant = combatantDoAtor(alvo);
  if (!combatant) return "";
  if (alvoTemManobraDisponivel(alvo)) return "agora";
  const perdidas = combatant.getFlag("odrite", "manobrasPerdidas") ?? 0;
  return perdidas < (alvo.system.manobrasPorRodada ?? 0) ? "proxima" : "";
}

/** @param {Actor} alvo */
export async function tirarManobra(alvo) {
  const quando = quandoPerdeManobra(alvo);
  if (!quando) return;

  const combatant = combatantDoAtor(alvo);
  const campo = quando === "agora" ? "manobrasUsadas" : "manobrasPerdidas";
  await gravar(combatant, { [`flags.odrite.${campo}`]: (combatant.getFlag("odrite", campo) ?? 0) + 1 });
  return ChatMessage.create({
    content: `<p>${game.i18n.format(
      quando === "agora" ? "ODRITE.Combate.ManobraTirada" : "ODRITE.Combate.ManobraTiradaProxima",
      { alvo: alvo.name }
    )}</p>`
  });
}

/** Fora de combate não há rodada para o efeito durar. */
export function podeDesestabilizar(alvo) {
  const combatant = combatantDoAtor(alvo);
  return !!combatant && !combatant.getFlag("odrite", "desestabilizado");
}

/** Todo ataque contra o alvo fica Fácil (+2) até o fim da rodada. */
export async function desestabilizar(alvo) {
  if (!podeDesestabilizar(alvo)) return;
  await gravar(combatantDoAtor(alvo), { "flags.odrite.desestabilizado": true });
  return ChatMessage.create({
    content: `<p>${game.i18n.format("ODRITE.Combate.Desestabilizado", { alvo: alvo.name })}</p>`
  });
}

/**
 * Registra o uso de uma manobra pelo personagem nesta rodada:
 * sempre consome 1 Manobra de Combate e, se a mesma ação já foi usada antes
 * na rodada, soma 1 Fadiga — exceto se estiver isento por um Acerto
 * Absoluto anterior (só vale pra "atacar") ou se a arma usada for de uma
 * categoria leve (Adagas, Bastões, Arcos, Bestas), que exigem menos
 * esforço e nunca contam fadiga por repetição (mas ainda consomem a
 * Manobra normalmente).
 * @param {Actor} atacante
 * @param {string} tipo Chave de ODRITE.acoesLivres.
 * @param {string} [categoriaArma] Categoria da arma usada, só relevante para "atacar".
 */
export async function registrarUsoManobra(atacante, tipo, categoriaArma) {
  if (atacante.type !== "character") return;

  const combatant = combatantDoAtor(atacante);
  if (!combatant) return;

  // Uma ação livre concedida por habilidade cobre a Manobra, mas não isenta
  // a Fadiga por repetição — o esforço aconteceu do mesmo jeito.
  const livre = await consumirAcaoLivre(atacante, tipo);

  const manobrasUsadas = combatant.getFlag("odrite", "manobrasUsadas") ?? 0;
  const updates = livre ? {} : { "flags.odrite.manobrasUsadas": manobrasUsadas + 1 };

  // Conjurar nunca cansa por repetição (a conjuração já cobra seu preço pelas
  // penalidades próprias) e Usar Consumíveis também não, por regra explícita.
  // Armas leves têm a mesma isenção por serem leves.
  //
  // O ajuste "fadigaPorRepeticao" desliga a regra inteira. Os contadores
  // deixam de ser gravados junto, senão uma rodada jogada com a regra
  // desligada deixaria resíduo que cobraria Fadiga indevida ao religá-la.
  const semFadigaRepeticao =
    !game.settings.get("odrite", "fadigaPorRepeticao") ||
    MANOBRAS_SEM_FADIGA_REPETICAO.includes(tipo) ||
    (tipo === "atacar" && CATEGORIAS_ARMAS_LEVES.includes(categoriaArma));

  if (!semFadigaRepeticao) {
    // Cada manobra declarada conta as próprias repetições.
    const chaveContador = tipo === "atacar" ? "usosAtacar" : `usosDeclaradas.${tipo}`;
    const usos = combatant.getFlag("odrite", chaveContador) ?? 0;
    const isento = tipo === "atacar" && !!combatant.getFlag("odrite", "isentoProximoAtacar");

    if (usos >= 1 && !isento) {
      await atacante.update({ "system.fadiga.value": atacante.system.fadiga.value + 1 });
      ChatMessage.create({
        content: `<p>${game.i18n.format("ODRITE.Combate.FadigaRepeticao", { nome: atacante.name })}</p>`,
        speaker: ChatMessage.getSpeaker({ actor: atacante })
      });
    }

    updates[`flags.odrite.${chaveContador}`] = usos + 1;
    if (isento) updates["flags.odrite.isentoProximoAtacar"] = false;
  }

  await combatant.update(updates);
}

/**
 * Marca que o próximo uso de "Atacar" nesta rodada não deve cobrar Fadiga
 * por repetição (concedido por um Acerto Absoluto).
 * @param {Actor} atacante
 */
export async function concederIsencaoProximoAtaque(atacante) {
  const combatant = combatantDoAtor(atacante);
  if (combatant) await combatant.setFlag("odrite", "isentoProximoAtacar", true);
}

/**
 * Equipamento com Durabilidade restante. Um item que chegou a zero está
 * quebrado e inutilizável, então não pode mais sustentar uma Manobra Defensiva.
 * O escudo de um personagem precisa também estar numa das mãos.
 * @param {Actor} actor
 * @param {string} tipo "escudo" | "armadura"
 * @returns {Item|undefined}
 */
export function equipamentoIntacto(actor, tipo) {
  return actor.items.find(
    (i) => i.type === tipo && estaEmpunhado(i) && (i.system.durabilidade?.value ?? 0) > 0
  );
}

/**
 * Arma elegível para Aparar: adagas, bastões, arcos e bestas estão fora pelo
 * livro, e a arma precisa estar empunhada e ter Durabilidade restante.
 * @param {Actor} actor
 * @returns {Item|undefined}
 */
function armaDeAparar(actor) {
  return actor.items.find(
    (i) =>
      i.type === "arma" &&
      estaEmpunhado(i) &&
      !CATEGORIAS_ARMAS_LEVES.includes(i.system.categoria) &&
      (i.system.durabilidade?.value ?? 0) > 0
  );
}

/**
 * Monta as Manobras Defensivas disponíveis contra um golpe.
 * @param {Actor} alvoActor
 * @param {string} tipoAtaque "corpoACorpo" | "distancia"
 * @param {string} [origem] "conjuracao" quando o dano vem de uma conjuração:
 *   Bloquear e Mitigar não funcionam contra Essência, só Esquivar.
 */
export function montarOpcoesDefesa(alvoActor, tipoAtaque, origem = "") {
  const opcoes = [];
  const deConjuracao = origem === "conjuracao";

  // Sussurros do Pacto (Preço 4): sem Manobras Defensivas por d4 dias.
  if (alvoActor.getFlag("odrite", "semManobrasDefensivas")) {
    return [{ tipo: "nenhuma", label: game.i18n.localize("ODRITE.Defesa.NaoDefender") }];
  }

  if (alvoActor.type === "character") {
    opcoes.push({ tipo: "esquivar", label: game.i18n.localize("ODRITE.Defesa.Esquivar") });

    if (tipoAtaque === "corpoACorpo" && armaDeAparar(alvoActor)) {
      opcoes.push({ tipo: "aparar", label: game.i18n.localize("ODRITE.Defesa.Aparar") });
    }

  } else if (alvoActor.type === "inimigo") {
    for (const manobra of alvoActor.items.filter((i) => i.type === "manobra" && i.system.defensiva)) {
      if (manobra.system.tipoDefesa === "aparar") {
        // Aparar é só corpo a corpo e exige arma inteira, igual ao personagem.
        if (tipoAtaque !== "corpoACorpo" || !manobraArmaDeAparar(alvoActor)) continue;
      }
      opcoes.push({ tipo: "manobraDefensiva", itemId: manobra.id, label: manobra.name });
    }
  }

  if (!deConjuracao && equipamentoIntacto(alvoActor, "escudo")) {
    opcoes.push({ tipo: "bloquear", label: game.i18n.localize("ODRITE.Defesa.Bloquear") });
  }

  if (!deConjuracao && equipamentoIntacto(alvoActor, "armadura")) {
    opcoes.push({ tipo: "mitigar", label: game.i18n.localize("ODRITE.Defesa.Mitigar") });
  }

  opcoes.push({ tipo: "nenhuma", label: game.i18n.localize("ODRITE.Defesa.NaoDefender") });
  return opcoes;
}

/**
 * Abençoar Escudo / Abençoar Armadura: enquanto a habilidade estiver na lista
 * de manutenção do portador, o equipamento perde só metade da Durabilidade
 * que perderia (arredondado para baixo, então um d4 de 1 não tira nada).
 * @param {Item} item Equipamento que vai perder Durabilidade.
 * @returns {Item|undefined} A habilidade que está protegendo o item.
 */
function bencaoAtiva(item) {
  const actor = item?.parent;
  if (!actor) return undefined;
  const mantidas = actor.getFlag("odrite", "conjuracoesAtivas") ?? [];
  return mantidas
    .map((a) => actor.items.get(a.itemId))
    .find((h) => h?.type === "habilidade" && h.system.reduzDesgaste === item.type);
}

/**
 * Rola o d4 de desgaste das Manobras Defensivas e desconta da Durabilidade do
 * equipamento usado. O valor rolado é descontado inteiro mesmo que passe do
 * que resta — o equipamento simplesmente quebra.
 *
 * Todo desgaste de equipamento passa por aqui, inclusive o da propriedade
 * Quebrar, porque as bênçãos valem para qualquer perda de Durabilidade.
 * @param {Item} item
 * @param {number} [faces]
 * @returns {Promise<{perdido: number, quebrou: boolean, bencao: string}>}
 */
async function reduzirDurabilidade(item, faces = 4) {
  const roll = await new Roll(`1d${faces}`).evaluate();

  const bencao = bencaoAtiva(item);
  const perdido = bencao ? Math.floor(roll.total / 2) : roll.total;

  const atual = item.system.durabilidade?.value ?? 0;
  const nova = Math.max(0, atual - perdido);
  await gravar(item, { "system.durabilidade.value": nova });

  if (bencao) {
    // Um d4 de 1 vira zero pelo arredondamento para baixo, e aí a mensagem
    // precisa dizer que nada foi perdido — "perde só 0" soa como defeito.
    ChatMessage.create({
      content: `<p>${game.i18n.format(
        perdido > 0 ? "ODRITE.Combate.DesgasteReduzido" : "ODRITE.Combate.DesgasteAnulado",
        { habilidade: bencao.name, item: item.name, rolado: roll.total, perdido }
      )}</p>`,
      speaker: ChatMessage.getSpeaker({ actor: item.parent })
    });
  }

  return { perdido, quebrou: nova <= 0, bencao: bencao?.name ?? "" };
}

async function atualizarVitalidade(actor, dano) {
  if (dano <= 0) return;
  const atual = actor.system.vitalidade.value;
  await actor.update({ "system.vitalidade.value": Math.max(0, atual - dano) });

  // Imobilizado por conjuração se desfaz assim que o alvo sofre dano.
  const imobilizado = condicaoNomeada(actor, "imobilizado");
  if (imobilizado?.system.removeAoSofrerDano) {
    await removerCondicaoNomeada(actor, "imobilizado");
    ChatMessage.create({
      content: `<p>${game.i18n.format("ODRITE.Condicao.ImobilizadoRompido", { alvo: actor.name })}</p>`,
      speaker: ChatMessage.getSpeaker({ actor })
    });
  }
}

/** @returns {Promise<ChatMessage|undefined>} Nada quando não há dano a sofrer. */
export async function aplicarDanoDireto(alvo, dano) {
  if (dano <= 0) return;

  if (alvo.isOwner) {
    await atualizarVitalidade(alvo, dano);
    return ChatMessage.create({
      content: `<p>${game.i18n.format("ODRITE.Defesa.DanoAplicado", { alvo: alvo.name, dano })}</p>`,
      speaker: ChatMessage.getSpeaker({ actor: alvo })
    });
  }

  return ChatMessage.create({
    content: "",
    whisper: ChatMessage.getWhisperRecipients("GM").map((u) => u.id),
    flags: { odrite: { danoPendente: { alvoUuid: alvo.uuid, dano } } }
  });
}

export async function aplicarDanoPendente(mensagem) {
  const pendente = mensagem.getFlag("odrite", "danoPendente");
  if (!pendente) return;
  const alvo = fromUuidSync(pendente.alvoUuid);
  if (!alvo) return;
  await atualizarVitalidade(alvo, pendente.dano);
  await ChatMessage.create({
    content: `<p>${game.i18n.format("ODRITE.Defesa.DanoAplicado", { alvo: alvo.name, dano: pendente.dano })}</p>`,
    speaker: ChatMessage.getSpeaker({ actor: alvo })
  });
}

/**
 * Registra o golpe que espera resposta. A pergunta em si aparece na janela de
 * reação (apps/reacao.mjs), que é aberta por esta mensagem.
 */
export async function postarPromptDefesa({ atacante, alvo, dano, tipoAtaque, origem = "", contraAtaque = false }) {
  const donos = game.users.filter((u) => !u.isGM && alvo.testUserPermission(u, "OWNER")).map((u) => u.id);
  const gms = game.users.filter((u) => u.isGM).map((u) => u.id);
  const whisper = [...new Set([...donos, ...gms])];

  const content = await foundry.applications.handlebars.renderTemplate(DEFESA_TEMPLATE, {
    atacanteNome: atacante.name,
    alvoNome: alvo.name,
    dano
  });

  return ChatMessage.create({
    content,
    whisper,
    flags: {
      odrite: {
        defesaPendente: {
          atacanteUuid: atacante.uuid,
          alvoUuid: alvo.uuid,
          dano,
          tipoAtaque,
          origem,
          contraAtaque,
          resolvida: false
        }
      }
    }
  });
}

/**
 * Esquivar: teste de Agilidade, Muito Difícil (-4) contra ataque à distância.
 * Sucesso anula o dano; falha reduz à metade, arredondando para baixo.
 *
 * Personagens e inimigos passam os dois por aqui — a manobra defensiva de
 * inimigo marcada como "esquivar" é a mesma mecânica, não uma cópia dela.
 * @param {Actor} alvo
 * @param {number} dano
 * @param {string} tipoAtaque
 * @param {string} titulo Nome que aparece no card da rolagem.
 * @returns {Promise<{danoFinal: number, resumo: string}>}
 */
async function resolverEsquiva(alvo, dano, tipoAtaque, titulo) {
  const agilidade = alvo.system.atributos.agilidade;
  const modificadores = alvo._modificadoresBase("agilidade");
  if (tipoAtaque === "distancia") {
    modificadores.push({ label: game.i18n.localize("ODRITE.Defesa.PenalidadeDistancia"), valor: -4 });
  }

  const resultado = await rolarTesteRollUnder({
    titulo,
    alvo: agilidade.value,
    atributoLabel: game.i18n.localize(ODRITE.atributos.agilidade),
    modificadores,
    tipoTeste: "manobra",
    atributoChave: "agilidade",
    // O alvo já declarou que esquiva ao clicar no card; a caixa só define a
    // dificuldade. Desistir aqui deixaria o ataque sem desfecho.
    obrigatorio: true,
    actor: alvo
  });

  if (resultado.sucesso) {
    return { danoFinal: 0, resumo: game.i18n.format("ODRITE.Defesa.ResultadoEsquivarSucesso", { alvo: alvo.name }) };
  }

  const danoFinal = Math.floor(dano / 2);
  return {
    danoFinal,
    resumo: game.i18n.format("ODRITE.Defesa.ResultadoEsquivarFalha", { alvo: alvo.name, dano: danoFinal })
  };
}

/**
 * Aparar: teste de Agilidade. Falhar significa receber o dano inteiro — ao
 * contrário de Esquivar, não há meio-termo, e a arma nem se desgasta. No
 * sucesso o dano é anulado, a arma perde o d4 rolado de Durabilidade e, se não
 * quebrar, concede um contra-ataque que não gasta Manobra.
 *
 * O que conta como "arma" muda entre personagem (item do tipo arma) e inimigo
 * (manobra com Durabilidade), então quem chama resolve isso e passa pronto.
 * @param {Actor} alvo
 * @param {Item|undefined} arma
 * @param {number} dano Dano a sofrer se o teste falhar.
 * @param {string} titulo Nome que aparece no card da rolagem.
 * @param {(arma: Item) => void} [contraAtacar]
 * @returns {Promise<{danoFinal: number, resumo: string, contraAtacou?: boolean}>}
 */
async function resolverAparar(alvo, arma, dano, titulo, contraAtacar) {
  if (!arma) {
    return {
      danoFinal: dano,
      resumo: game.i18n.format("ODRITE.Defesa.ResultadoApararSemArma", { alvo: alvo.name, dano })
    };
  }

  const resultado = await rolarTesteRollUnder({
    titulo,
    alvo: alvo.system.atributos.agilidade.value,
    atributoLabel: game.i18n.localize(ODRITE.atributos.agilidade),
    modificadores: alvo._modificadoresBase("agilidade"),
    tipoTeste: "manobra",
    atributoChave: "agilidade",
    // Mesma razão de Esquivar: a defesa já foi declarada no card.
    obrigatorio: true,
    actor: alvo
  });

  if (!resultado.sucesso) {
    return {
      danoFinal: dano,
      resumo: game.i18n.format("ODRITE.Defesa.ResultadoApararFalha", { alvo: alvo.name, dano })
    };
  }

  const desgaste = await reduzirDurabilidade(arma);
  if (!desgaste.quebrou) contraAtacar?.(arma);

  return {
    danoFinal: 0,
    contraAtacou: !desgaste.quebrou,
    resumo: game.i18n.format(
      desgaste.quebrou ? "ODRITE.Defesa.ResultadoApararQuebrou" : "ODRITE.Defesa.ResultadoApararSucesso",
      { alvo: alvo.name, durabilidade: desgaste.perdido, arma: arma.name }
    )
  };
}

/**
 * Manobra ofensiva de inimigo que representa a arma empunhada: é dela que sai
 * a Durabilidade gasta ao Aparar e o contra-ataque.
 * @param {Actor} actor
 * @returns {Item|undefined}
 */
function manobraArmaDeAparar(actor) {
  return actor.items.find(
    (i) => i.type === "manobra" && i.system.ofensiva && (i.system.durabilidade?.value ?? 0) > 0
  );
}

/**
 * Valor Alvo de um teste de Agilidade em combate, antes da dificuldade que o
 * jogador declarar. Serve para as janelas mostrarem a chance de cada escolha.
 * @param {Actor} actor
 * @param {number} [penalidade]
 */
export function alvoDeAgilidade(actor, penalidade = 0) {
  const modificadores = [
    ...actor._modificadoresBase("agilidade"),
    ...coletarModificadores(actor, { tipoTeste: "manobra", atributoChave: "agilidade" })
  ];
  const debilitado = combatantDoAtor(actor)?.getFlag("odrite", "debilitado") ? -4 : 0;
  return modificadores.reduce((total, mod) => total + mod.valor, actor.system.atributos.agilidade.value)
    + penalidade + debilitado;
}

/**
 * Se o alvo ainda tem com que pagar a Manobra Defensiva. Entre o golpe e a
 * resposta, outra defesa pode ter gasto a última.
 */
export function podePagarDefesa(alvo, tipo) {
  return tipo === "nenhuma" || !combatantDoAtor(alvo) ||
    alvoTemManobraDisponivel(alvo) || temAcaoLivreDisponivel(alvo, tipo);
}

// Defesas já reivindicadas nesta tela: a flag só chega depois da gravação, e
// dois pedidos quase simultâneos passariam os dois por ela.
const reivindicadas = new Set();

/**
 * Grava no card de defesa. Roda na tela do mestre, que é quem pode alterar
 * qualquer mensagem.
 * @param {{id: string, conteudo?: string, danoSofrido?: number}} pedido Sem
 *   `conteudo`, reivindica a resolução; com ele, escreve o desfecho.
 * @returns {Promise<boolean>} False se a defesa já foi resolvida por alguém.
 */
export async function gravarDefesa({ id, conteudo, danoSofrido = 0 }) {
  const mensagem = game.messages.get(id);
  const pendente = mensagem?.getFlag("odrite", "defesaPendente");
  if (!pendente) return false;

  if (conteudo !== undefined) {
    await mensagem.update({ content: conteudo, "flags.odrite.defesaPendente.danoSofrido": danoSofrido });
    return true;
  }

  if (pendente.resolvida || reivindicadas.has(id)) return false;
  reivindicadas.add(id);
  await mensagem.update({ "flags.odrite.defesaPendente.resolvida": true });
  return true;
}

/**
 * Leva a gravação até quem pode fazê-la. O card pertence a quem atacou, então
 * o jogador atacado não consegue alterá-lo e precisa pedir ao mestre.
 * @returns {Promise<boolean|null>} Null quando não há quem grave.
 */
async function pedirGravacaoDefesa(mensagem, desfecho = {}) {
  const pedido = { id: mensagem.id, ...desfecho };
  const mestre = game.users.activeGM;

  if (mestre && !mestre.isSelf) {
    try {
      return await mestre.query("odrite.gravarDefesa", pedido, { timeout: 10000 });
    } catch (erro) {
      console.error("Lendas de Odrite | O mestre não respondeu à defesa:", erro);
      return null;
    }
  }
  return mensagem.isOwner ? gravarDefesa(pedido) : null;
}

/**
 * Resolve a resposta do alvo a um golpe que acertou.
 * @param {ChatMessage} mensagem Card com a flag `defesaPendente`.
 * @param {string} tipo
 * @param {string} [itemId]
 * @param {object} [opcoes]
 * @param {boolean} [opcoes.expirou] O prazo da janela de reação acabou.
 * @returns {Promise<boolean>} False quando a resposta foi recusada e o golpe
 *   continua esperando outra.
 */
export async function resolverDefesa(mensagem, tipo, itemId, { expirou = false } = {}) {
  const pendente = mensagem.getFlag("odrite", "defesaPendente");
  if (!pendente || pendente.resolvida) return true;

  const alvo = fromUuidSync(pendente.alvoUuid);
  const atacante = fromUuidSync(pendente.atacanteUuid);
  if (!alvo?.isOwner) return true;

  const recusar = (aviso) => {
    ui.notifications.warn(aviso);
    return false;
  };

  // O equipamento pode ter sido guardado depois que a janela abriu. Sem
  // esta conferência, Bloquear anularia o dano sem escudo nenhum na mão.
  if (
    (tipo === "bloquear" && !equipamentoIntacto(alvo, "escudo")) ||
    (tipo === "aparar" && !armaDeAparar(alvo))
  ) {
    return recusar(game.i18n.localize("ODRITE.Aviso.DefesaSemEquipamento"));
  }

  if (!podePagarDefesa(alvo, tipo)) {
    return recusar(game.i18n.format("ODRITE.Aviso.SemManobras", {
      nome: alvo.name, max: alvo.system.manobrasPorRodada ?? 0
    }));
  }

  // Reivindica a resolução antes de qualquer rolagem ou diálogo, para o mesmo
  // golpe não ser respondido duas vezes.
  const reivindicou = await pedirGravacaoDefesa(mensagem);
  if (reivindicou === null) return recusar(game.i18n.localize("ODRITE.Aviso.SemMestreDefesa"));
  if (!reivindicou) return true;

  if (tipo !== "nenhuma") {
    const combatant = combatantDoAtor(alvo);
    // Habilidades como "Esquivar uma vez por rodada sem contabilizar em suas
    // Manobras de Combate" entram aqui.
    if (combatant && !(await consumirAcaoLivre(alvo, tipo))) {
      const usadas = combatant.getFlag("odrite", "manobrasUsadas") ?? 0;
      await combatant.setFlag("odrite", "manobrasUsadas", usadas + 1);
    }
  }

  let danoFinal = pendente.dano;
  let resumo;
  let contraAtacou = false;

  if (tipo === "bloquear") {
    const escudo = equipamentoIntacto(alvo, "escudo");
    danoFinal = 0;
    const desgaste = escudo ? await reduzirDurabilidade(escudo) : { perdido: 0, quebrou: false };
    resumo = game.i18n.format(
      desgaste.quebrou ? "ODRITE.Defesa.ResultadoBloquearQuebrou" : "ODRITE.Defesa.ResultadoBloquear",
      { alvo: alvo.name, durabilidade: desgaste.perdido, escudo: escudo?.name ?? "" }
    );
  } else if (tipo === "aparar") {
    ({ danoFinal, resumo, contraAtacou } = await resolverAparar(
      alvo, armaDeAparar(alvo), pendente.dano, game.i18n.localize("ODRITE.Defesa.Aparar"),
      (arma) => {
        if (atacante) alvo.rollAtaque(arma.id, atacante, { semManobra: true, contraAtaque: true });
      }
    ));
  } else if (tipo === "esquivar") {
    ({ danoFinal, resumo } = await resolverEsquiva(
      alvo, pendente.dano, pendente.tipoAtaque, game.i18n.localize("ODRITE.Defesa.Esquivar")
    ));
  } else if (tipo === "mitigar") {
    // A armadura absorve o golpe inteiro e perde o d4 rolado de Durabilidade.
    const armadura = equipamentoIntacto(alvo, "armadura");

    if (!armadura) {
      danoFinal = pendente.dano;
      resumo = game.i18n.format("ODRITE.Defesa.ResultadoMitigarSemArmadura", { alvo: alvo.name, dano: danoFinal });
    } else {
      danoFinal = 0;
      const desgaste = await reduzirDurabilidade(armadura);
      resumo = game.i18n.format(
        desgaste.quebrou ? "ODRITE.Defesa.ResultadoMitigarQuebrou" : "ODRITE.Defesa.ResultadoMitigar",
        { alvo: alvo.name, durabilidade: desgaste.perdido, armadura: armadura.name }
      );
    }
  } else if (tipo === "manobraDefensiva") {
    const manobra = alvo.items.get(itemId);
    const nome = manobra?.name ?? "?";

    // A manobra declara qual Manobra Defensiva do livro ela é, e daí em diante
    // segue exatamente a mesma mecânica do personagem.
    if (manobra?.system.tipoDefesa === "esquivar") {
      ({ danoFinal, resumo } = await resolverEsquiva(alvo, pendente.dano, pendente.tipoAtaque, nome));
    } else if (manobra?.system.tipoDefesa === "aparar") {
      ({ danoFinal, resumo } = await resolverAparar(
        alvo, manobraArmaDeAparar(alvo), pendente.dano, nome,
        (arma) => {
          if (atacante) alvo.rollManobra(arma.id, atacante, { semManobra: true, contraAtaque: true });
        }
      ));
    } else {
      // Defesa própria da criatura (couraça reflexiva, asa que desvia): anula
      // o dano e fica na narração do mestre.
      danoFinal = 0;
      resumo = game.i18n.format("ODRITE.Defesa.ResultadoManobraDefensiva", { alvo: alvo.name, manobra: nome });
    }
  } else {
    resumo = game.i18n.format("ODRITE.Defesa.ResultadoNenhuma", { alvo: alvo.name, dano: danoFinal });
  }

  await atualizarVitalidade(alvo, danoFinal);

  if (expirou) resumo = `${game.i18n.localize("ODRITE.Reacao.Expirou")} ${resumo}`;
  await pedirGravacaoDefesa(mensagem, {
    conteudo: `<div class="odrite chat-card"><p>${resumo}</p></div>`,
    danoSofrido: danoFinal
  });

  // Aparar já rendeu um contra-ataque; não abre outro.
  Hooks.callAll("odrite.golpeRecebido", {
    alvo, atacante, tipoAtaque: pendente.tipoAtaque, contraAtaque: pendente.contraAtaque || contraAtacou
  });
  return true;
}

/**
 * Resolve um acerto comum. Os dois benefícios opcionais vêm do Dado de
 * Treinamento com resultado 1: aplicar a Propriedade da arma, ou impedir
 * que o alvo use Manobras Defensivas em reação.
 *
 * `origem` identifica de onde vem o dano. "conjuracao" restringe as defesas
 * disponíveis: Essência não é aparada por escudo nem absorvida por armadura.
 */
export async function processarAcerto({
  atacante,
  alvo,
  dano,
  tipoAtaque,
  item = null,
  aplicarPropriedadeArma = false,
  negarDefesa = false,
  origem = "",
  contraAtaque = false
}) {
  const comPropriedade = aplicarPropriedadeArma && item
    ? await aplicarPropriedade({ atacante, alvo, item, dano, tipoAtaque })
    : dano;

  // A represália (Barreira Defletora) anula parte do golpe antes de qualquer
  // outra coisa, então o prompt de defesa já mostra o dano reduzido. O que foi
  // anulado volta como dano puro: não abre defesa nem outra represália.
  const anulado = await calcularRepresalia({ atacante, alvo, dano: comPropriedade, tipoAtaque });
  if (anulado > 0) await aplicarDanoDireto(atacante, anulado);
  const danoFinal = comPropriedade - anulado;

  const direcaoReativa =
    (atacante.type === "inimigo" && alvo.type === "character") ||
    (atacante.type === "character" && alvo.type === "inimigo");

  if (!negarDefesa && direcaoReativa && alvoTemManobraDisponivel(alvo)) {
    const opcoes = montarOpcoesDefesa(alvo, tipoAtaque, origem);
    if (opcoes.length > 1) {
      return postarPromptDefesa({ atacante, alvo, dano: danoFinal, tipoAtaque, origem, contraAtaque });
    }
  }

  return aplicarDanoDireto(alvo, danoFinal);
}

/**
 * Dado de Treinamento 1 em um acerto: o atacante escolhe entre aplicar a
 * Propriedade da arma ou impedir Manobras Defensivas do alvo. Sem
 * Propriedade definida no item, resta apenas negar a defesa.
 * @returns {Promise<"propriedade"|"negarDefesa">}
 */
export async function escolherBeneficioTreinamento(item) {
  const temPropriedade = !!(item?.system.propriedade ?? "").trim();
  if (!temPropriedade) return "negarDefesa";

  const escolha = await foundry.applications.api.DialogV2.wait({
    window: { title: game.i18n.localize("ODRITE.Combate.BeneficioTreinamento") },
    content: `<p>${game.i18n.localize("ODRITE.Combate.BeneficioPergunta")}</p>`,
    buttons: [
      {
        action: "propriedade",
        label: game.i18n.format("ODRITE.Combate.BeneficioPropriedade", { propriedade: item.system.propriedade })
      },
      { action: "negarDefesa", label: game.i18n.localize("ODRITE.Combate.BeneficioNegarDefesa") }
    ],
    modal: true
  });

  return escolha === "propriedade" ? "propriedade" : "negarDefesa";
}

/**
 * Dado de Treinamento 1 em uma falha (que não seja Falha Absoluta):
 * permite refazer o teste de acerto.
 * @returns {Promise<boolean>}
 */
export async function perguntarRefazerAtaque() {
  const escolha = await foundry.applications.api.DialogV2.wait({
    window: { title: game.i18n.localize("ODRITE.Combate.RefazerAtaqueTitulo") },
    content: `<p>${game.i18n.localize("ODRITE.Combate.RefazerAtaquePergunta")}</p>`,
    buttons: [
      { action: "refazer", label: game.i18n.localize("ODRITE.Combate.RefazerAtaque"), default: true },
      { action: "aceitar", label: game.i18n.localize("ODRITE.Combate.AceitarFalhaAtaque") }
    ],
    modal: true
  });

  return escolha === "refazer";
}

/**
 * Falha Absoluta: quem atacou perde o resto das manobras da rodada e,
 * se for personagem, recebe 2 Pontos de Fadiga.
 * @param {Actor} atacante
 */
export async function processarFalhaAbsoluta(atacante) {
  const combatant = combatantDoAtor(atacante);
  if (combatant) {
    const max = atacante.system.manobrasPorRodada ?? 0;
    await combatant.setFlag("odrite", "manobrasUsadas", max);
  }

  if (atacante.type === "character") {
    await atacante.update({ "system.fadiga.value": atacante.system.fadiga.value + 2 });
  }

  return ChatMessage.create({
    content: `<p>${game.i18n.format("ODRITE.Combate.FalhaAbsolutaResultado", { nome: atacante.name })}</p>`,
    speaker: ChatMessage.getSpeaker({ actor: atacante })
  });
}

// --- Propriedades (aplicadas só em Acerto Absoluto) ---

async function aplicarSangrar({ alvo }) {
  // Aplicar Sangrar num alvo que já sangra agrava o efeito (+1 por turno,
  // até 5) em vez de criar uma segunda condição.
  await aplicarCondicaoNomeada(alvo, "sangrando");
  return { danoExtra: 0 };
}

async function aplicarMutilar() {
  const bonus = await new Roll("1d4").evaluate();
  ChatMessage.create({ content: `<p>${game.i18n.format("ODRITE.Combate.Propriedade.MutilarAplicado", { dano: bonus.total })}</p>` });
  return { danoExtra: bonus.total };
}

async function aplicarDerrubar({ alvo }) {
  // Só a Condição: o ícone no token é derivado dela por apps/status.mjs.
  await aplicarCondicaoNomeada(alvo, "caido");
  return { danoExtra: 0 };
}

async function escolherItemQuebrar(alvo) {
  const opcoes = ["arma", "armadura", "escudo"]
    .map((tipo) => {
      // O que está em uso apanha primeiro; o guardado só na falta dele.
      const itens = alvo.items.filter((i) => i.type === tipo);
      return { tipo, item: itens.find(estaEmpunhado) ?? itens[0] };
    })
    .filter((o) => o.item);

  if (!opcoes.length) return null;

  const resultado = await foundry.applications.api.DialogV2.wait({
    window: { title: game.i18n.localize("ODRITE.Combate.Propriedade.Quebrar") },
    content: `<p>${game.i18n.format("ODRITE.Combate.Propriedade.EscolherItem", { alvo: alvo.name })}</p>`,
    buttons: opcoes.map((o) => ({
      action: o.item.id,
      label: `${game.i18n.localize(LABEL_TIPO_ITEM[o.tipo])}: ${o.item.name}`
    })),
    modal: true
  });

  return alvo.items.get(resultado) ?? null;
}

async function aplicarQuebrar({ alvo }) {
  const item = await escolherItemQuebrar(alvo);
  if (!item) return { danoExtra: 0 };

  const desgaste = await reduzirDurabilidade(item);

  ChatMessage.create({
    content: `<p>${game.i18n.format("ODRITE.Combate.Propriedade.QuebrarAplicado", { item: item.name, durabilidade: desgaste.perdido })}</p>`
  });
  return { danoExtra: 0 };
}

async function aplicarDebilitar({ alvo }) {
  const combatant = combatantDoAtor(alvo);
  if (combatant) await gravar(combatant, { "flags.odrite.debilitado": true });
  ChatMessage.create({ content: `<p>${game.i18n.format("ODRITE.Combate.Propriedade.DebilitarAplicado", { alvo: alvo.name })}</p>` });
  return { danoExtra: 0 };
}

async function aplicarAtrasar({ alvo }) {
  const combatant = combatantDoAtor(alvo);
  if (combatant) await gravar(combatant, { "flags.odrite.atrasado": true });
  ChatMessage.create({ content: `<p>${game.i18n.format("ODRITE.Combate.Propriedade.AtrasarAplicado", { alvo: alvo.name })}</p>` });
  return { danoExtra: 0 };
}

async function aplicarAmaldicoar({ alvo }) {
  // Só personagens acumulam Mácula; inimigos já são criaturas da Mácula.
  await ganharPontoMacula(alvo, game.i18n.localize("ODRITE.Macula.MotivoAmaldicoar"));
  return { danoExtra: 0 };
}

const PROPRIEDADES = {
  sangrar: aplicarSangrar,
  mutilar: aplicarMutilar,
  derrubar: aplicarDerrubar,
  quebrar: aplicarQuebrar,
  debilitar: aplicarDebilitar,
  atrasar: aplicarAtrasar,
  amaldicoar: aplicarAmaldicoar
};

async function aplicarPropriedade({ atacante, alvo, item, dano, tipoAtaque }) {
  const nomeProp = (item?.system.propriedade ?? "").trim();
  if (!nomeProp) return dano;

  const chave = normalizarPropriedade(nomeProp);
  const handler = PROPRIEDADES[chave];
  if (!handler) {
    ChatMessage.create({ content: `<p>${game.i18n.format("ODRITE.Combate.Propriedade.Generica", { propriedade: nomeProp })}</p>` });
    return dano;
  }

  const resultado = await handler({ atacante, alvo, item, dano, tipoAtaque });
  return dano + (resultado?.danoExtra ?? 0);
}

/**
 * Como `aplicarDanoDireto`, devolve a mensagem do dano, ou nada se não houve.
 *
 * Acerto Absoluto (não-fatal): nunca há prompt de defesa; aplica a
 * Propriedade da arma/manobra; se o atacante for inimigo e o alvo um
 * personagem, força um Teste de Resistência (falha = Ferimento Permanente).
 */
export async function processarAcertoAbsoluto({ atacante, alvo, item, dano, tipoAtaque }) {
  // O teste de Resistência do Ferimento roda ANTES da Propriedade ser
  // aplicada: como esse teste também passa por rolarTesteRollUnder, se a
  // Propriedade fosse aplicada primeiro (ex: Debilitar), o próprio teste de
  // ferimento consumiria o efeito de "próxima rolagem" em vez do alvo.
  if (atacante.type === "inimigo" && alvo.type === "character") {
    await testarResistenciaFerimento(alvo);
  }

  const danoFinal = await aplicarPropriedade({ atacante, alvo, item, dano, tipoAtaque });

  return aplicarDanoDireto(alvo, danoFinal);
}

/**
 * Testa a Resistência do alvo depois de sofrer um Acerto Absoluto de um
 * inimigo; em caso de falha, rola 1d8 na tabela de Ferimentos Permanentes.
 * @param {Actor} alvo
 */
export async function testarResistenciaFerimento(alvo) {
  const resistencia = alvo.system.atributos.resistencia;
  const resultado = await rolarTesteRollUnder({
    titulo: game.i18n.localize("ODRITE.Combate.TesteResistenciaFerimento"),
    alvo: resistencia.value,
    atributoLabel: game.i18n.localize(ODRITE.atributos.resistencia),
    modificadores: alvo._modificadoresBase("resistencia"),
    tipoTeste: "atributo",
    atributoChave: "resistencia",
    obrigatorio: true,
    actor: alvo
  });

  if (resultado.sucesso) return;

  const rolagem = await new Roll("1d8").evaluate();
  await aplicarFerimentoPermanente(alvo, rolagem.total);
}

/**
 * Aplica a consequência da tabela de Ferimentos Permanentes (1d8), incluindo
 * a sub-tabela de Mutilações (1d4) no resultado 8.
 * @param {Actor} alvo
 * @param {number} resultado Resultado do 1d8.
 */
export async function aplicarFerimentoPermanente(alvo, resultado) {
  let descricao;
  const changes = {};

  if (resultado === 1) {
    changes["system.fadiga.reducaoLimite"] = (alvo.system.fadiga.reducaoLimite ?? 0) + 1;
    descricao = game.i18n.localize("ODRITE.Ferimento.Leve");
  } else if (resultado === 8) {
    const rolagemMutilacao = await new Roll("1d4").evaluate();
    const chave = MUTILACOES[rolagemMutilacao.total - 1];
    changes["system.mutilacoes"] = [...(alvo.system.mutilacoes ?? []), chave];
    descricao = game.i18n.localize(MUTILACAO_LABELS[chave]);
  } else {
    const chaveAtributo = ATRIBUTO_POR_RESULTADO_FERIMENTO[resultado];
    const atual = alvo.system.atributos[chaveAtributo].value;
    changes[`system.atributos.${chaveAtributo}.value`] = Math.max(0, atual - 2);
    descricao = game.i18n.format("ODRITE.Ferimento.Atributo", {
      atributo: game.i18n.localize(ODRITE.atributos[chaveAtributo])
    });
  }

  changes["system.ferimentosPermanentes"] = [...(alvo.system.ferimentosPermanentes ?? []), descricao];
  await alvo.update(changes);

  return ChatMessage.create({
    content: `<p>${game.i18n.format("ODRITE.Ferimento.Anuncio", { alvo: alvo.name, descricao })}</p>`,
    speaker: ChatMessage.getSpeaker({ actor: alvo })
  });
}

/**
 * Acerto Absoluto Fatal (d20 e dado secundário saíram 1 juntos): substitui
 * todo o processamento normal. Sucesso na Resistência do alvo = vitalidade 1;
 * falha = inimigo morre / personagem vai a 0.
 */
export async function processarAcertoFatal({ atacante, alvo }) {
  const resistencia = alvo.system.atributos.resistencia;
  const resultado = await rolarTesteRollUnder({
    titulo: game.i18n.localize("ODRITE.Combate.TesteResistenciaFatal"),
    alvo: resistencia.value,
    atributoLabel: game.i18n.localize(ODRITE.atributos.resistencia),
    modificadores: alvo._modificadoresBase("resistencia"),
    tipoTeste: "atributo",
    atributoChave: "resistencia",
    obrigatorio: true,
    actor: alvo
  });

  if (resultado.sucesso) {
    await gravar(alvo, { "system.vitalidade.value": 1 });
    return ChatMessage.create({
      content: `<p>${game.i18n.format("ODRITE.Combate.FatalSucesso", { alvo: alvo.name })}</p>`,
      speaker: ChatMessage.getSpeaker({ actor: alvo })
    });
  }

  await gravar(alvo, { "system.vitalidade.value": 0 });
  const chave = alvo.type === "inimigo" ? "ODRITE.Combate.FatalMorte" : "ODRITE.Combate.FatalZero";
  return ChatMessage.create({
    content: `<p>${game.i18n.format(chave, { alvo: alvo.name })}</p>`,
    speaker: ChatMessage.getSpeaker({ actor: alvo })
  });
}

/**
 * Estanca o Sangramento do personagem: custa 2 manobras, ou 1 manobra +
 * 1 Kit Medicinal (se houver ambas opções disponíveis, pergunta qual usar).
 * @param {Actor} actor
 */
export async function estancarSangramento(actor) {
  if (!podeUsarManobra(actor)) return;

  const combatant = combatantDoAtor(actor);
  if (!combatant) return;

  const max = actor.system.manobrasPorRodada ?? 0;
  const usadas = combatant.getFlag("odrite", "manobrasUsadas") ?? 0;
  const disponiveis = max - usadas;
  const kit = actor.items.find((i) => i.type === "item" && normalizarPropriedade(i.name).includes("kit medicinal"));

  let custoManobras;
  let usouKit = false;

  if (disponiveis >= 2 && kit) {
    const escolha = await foundry.applications.api.DialogV2.wait({
      window: { title: game.i18n.localize("ODRITE.Combate.EstancarSangramento") },
      content: `<p>${game.i18n.localize("ODRITE.Combate.EstancarPergunta")}</p>`,
      buttons: [
        { action: "duasManobras", label: game.i18n.localize("ODRITE.Combate.DuasManobras") },
        { action: "manobraEKit", label: game.i18n.localize("ODRITE.Combate.ManobraEKit") }
      ],
      modal: true
    });
    custoManobras = escolha === "manobraEKit" ? 1 : 2;
    usouKit = escolha === "manobraEKit";
  } else if (disponiveis >= 2) {
    custoManobras = 2;
  } else if (disponiveis >= 1 && kit) {
    custoManobras = 1;
    usouKit = true;
  } else {
    return ui.notifications.warn(game.i18n.localize("ODRITE.Aviso.SemRecursoEstancar"));
  }

  if (usouKit) await kit.update({ "system.quantidade": Math.max(0, kit.system.quantidade - 1) });

  await combatant.setFlag("odrite", "manobrasUsadas", usadas + custoManobras);
  await removerCondicaoNomeada(actor, "sangrando");

  return ChatMessage.create({
    content: `<p>${game.i18n.format("ODRITE.Combate.SangramentoEstancado", { alvo: actor.name })}</p>`,
    speaker: ChatMessage.getSpeaker({ actor })
  });
}

/**
 * Consome Manobras de Combate do ator, avisando se não houver disponíveis.
 * Fora de combate não há custo.
 * @returns {Promise<boolean>} Se a ação pode prosseguir.
 */
async function consumirManobras(actor, quantidade) {
  const combatant = combatantDoAtor(actor);
  if (!combatant) return true;

  const max = actor.system.manobrasPorRodada ?? 0;
  const usadas = combatant.getFlag("odrite", "manobrasUsadas") ?? 0;
  if (usadas + quantidade > max) {
    ui.notifications.warn(game.i18n.localize("ODRITE.Aviso.SemManobrasDisponiveis"));
    return false;
  }

  await combatant.setFlag("odrite", "manobrasUsadas", usadas + quantidade);
  return true;
}

/**
 * Reerguer-se da condição Caído: custa 1 Manobra de Combate, sem teste.
 * @param {Actor} actor
 */
export async function levantarSe(actor) {
  if (!condicaoNomeada(actor, "caido")) return;
  if (!(await consumirManobras(actor, 1))) return;

  await removerCondicaoNomeada(actor, "caido");

  return ChatMessage.create({
    content: `<p>${game.i18n.format("ODRITE.Condicao.Levantou", { nome: actor.name })}</p>`,
    speaker: ChatMessage.getSpeaker({ actor })
  });
}

/**
 * Tentativa de se livrar da condição Imobilizado: custa 1 Manobra de Combate
 * e exige um teste do atributo definido na condição (Força por padrão — cada
 * conjuração pode exigir outro).
 * @param {Actor} actor
 */
export async function libertarSe(actor) {
  const condicao = condicaoNomeada(actor, "imobilizado");
  if (!condicao) return;
  if (!(await consumirManobras(actor, 1))) return;

  const chave = condicao.system.atributoEscape || "forca";
  const resultado = await rolarTesteRollUnder({
    titulo: game.i18n.localize("ODRITE.Condicao.TesteLibertar"),
    alvo: actor.system.atributos[chave].value,
    atributoLabel: game.i18n.localize(ODRITE.atributos[chave]),
    modificadores: actor._modificadoresBase(chave),
    tipoTeste: "manobra",
    atributoChave: chave,
    // A Manobra já foi cobrada acima, então não há como voltar atrás.
    obrigatorio: true,
    actor
  });

  if (!resultado.sucesso) {
    return ChatMessage.create({
      content: `<p>${game.i18n.format("ODRITE.Condicao.LibertarFalha", { nome: actor.name })}</p>`,
      speaker: ChatMessage.getSpeaker({ actor })
    });
  }

  await removerCondicaoNomeada(actor, "imobilizado");
  return ChatMessage.create({
    content: `<p>${game.i18n.format("ODRITE.Condicao.LibertarSucesso", { nome: actor.name })}</p>`,
    speaker: ChatMessage.getSpeaker({ actor })
  });
}

/**
 * Clique numa das mãos de uma arma ou escudo: empunha, guarda ou muda de mão.
 *
 * Sacar ou trocar de arma custa 1 Manobra em combate. O custo é de tirar o
 * item de onde estava guardado: soltar, passar de uma mão para a outra ou
 * firmar a segunda mão numa arma já empunhada sai de graça.
 * @param {Actor} actor
 * @param {Item} item
 * @param {"direita"|"esquerda"} mao
 */
export async function alternarMao(actor, item, mao) {
  const { empunhado, updates } = calcularTrocaDeMao(actor, item, mao);
  const sacando = !item.system.empunhado && !!empunhado;

  if (sacando) {
    if (!podeUsarManobra(actor, "sacar")) return;

    const combatant = combatantDoAtor(actor);
    if (combatant) {
      if (!(await consumirAcaoLivre(actor, "sacar"))) {
        const usadas = combatant.getFlag("odrite", "manobrasUsadas") ?? 0;
        await combatant.setFlag("odrite", "manobrasUsadas", usadas + 1);
      }
      ChatMessage.create({
        content: `<p>${game.i18n.format("ODRITE.Combate.ItemSacado", { nome: actor.name, item: item.name })}</p>`,
        speaker: ChatMessage.getSpeaker({ actor })
      });
    }
  }

  return actor.updateEmbeddedDocuments("Item", updates);
}

/**
 * Recarrega uma arma (ex: besta) que exige recarga após o disparo. Em
 * combate, custa 1 Manobra; fora de combate não há custo. Sem manobras
 * disponíveis, a recarga é recusada.
 * @param {Actor} actor
 * @param {Item} item
 */
export async function recarregarArma(actor, item) {
  if (item.system.carregada) {
    return ui.notifications.warn(game.i18n.localize("ODRITE.Aviso.ArmaJaCarregada"));
  }
  if (!podeUsarManobra(actor)) return;

  const combatant = combatantDoAtor(actor);
  if (combatant && !(await consumirAcaoLivre(actor, "recarregar"))) {
    const max = actor.system.manobrasPorRodada ?? 0;
    const usadas = combatant.getFlag("odrite", "manobrasUsadas") ?? 0;
    if (usadas >= max) {
      return ui.notifications.warn(game.i18n.localize("ODRITE.Aviso.SemManobraRecarregar"));
    }
    await combatant.setFlag("odrite", "manobrasUsadas", usadas + 1);
  }

  await item.update({ "system.carregada": true });

  return ChatMessage.create({
    content: `<p>${game.i18n.format("ODRITE.Combate.ArmaRecarregada", { nome: actor.name, arma: item.name })}</p>`,
    speaker: ChatMessage.getSpeaker({ actor })
  });
}

/* ---------------------------------------- */
/*  Manobras declaradas                     */
/* ---------------------------------------- */

/** Itens com que o ator pode desferir um Golpe Oportuno: o alvo está adjacente. */
export function armasCorpoACorpo(actor) {
  return actor.items.filter((i) =>
    i.system.tipoAtaque === "corpoACorpo" &&
    (i.type === "arma" ? !motivoArmaIndisponivel(actor, i) : i.type === "manobra" && i.system.ofensiva)
  );
}

/**
 * O que impede o ator de declarar a manobra agora.
 * @param {Actor} actor
 * @param {string} chave Chave de ODRITE.manobrasDeclaradas.
 * @param {number} [custo] 0 quando uma habilidade concede a manobra.
 * @returns {string} Vazio quando nada impede.
 */
export function motivoManobraDeclarada(actor, chave, custo = 1) {
  const impedimento = motivoSemManobra(actor, chave, custo);
  if (impedimento) return impedimento;

  const combatant = combatantDoAtor(actor);
  if (!combatant) return game.i18n.localize("ODRITE.ManobraDeclarada.ForaDeCombate");

  if (chave === "movimentar" && combatant.parent.round &&
    combatant.getFlag("odrite", "semMovimentarNaRodada") === combatant.parent.round) {
    return game.i18n.format("ODRITE.Combate.AtrasadoAviso", { alvo: actor.name });
  }
  if (chave === "resguardar" && combatant.getFlag("odrite", "resguardado")) {
    return game.i18n.format("ODRITE.ManobraDeclarada.JaResguardado", { nome: actor.name });
  }
  if (chave === "golpeOportuno" && !armasCorpoACorpo(actor).length) {
    return game.i18n.format("ODRITE.ManobraDeclarada.SemArma", { nome: actor.name });
  }
  return "";
}

/**
 * Até quantos metros a manobra leva o ator. Desvencilhar rende metade do
 * Deslocamento, a não ser com a habilidade Desvencilhar Aprimorado.
 * @param {Actor} actor
 * @param {string} chave
 * @returns {number}
 */
export function metrosDaManobra(actor, chave) {
  const total = actor.system.deslocamentoEfetivo ?? actor.system.deslocamento ?? 0;
  const inteiro = chave !== "desvencilhar" || actor.items.some(
    (i) => i.type === "habilidade" && normalizarPropriedade(i.name) === "desvencilhar aprimorado"
  );
  return inteiro ? total : Math.floor(total / 2);
}

/**
 * Declara uma manobra que nenhum teste dispara (Movimentar, Resguardar...):
 * cobra a Manobra de Combate, aplica o efeito que houver e anuncia no chat.
 * @param {Actor} actor
 * @param {string} chave Chave de ODRITE.manobrasDeclaradas.
 * @param {object} [opcoes]
 * @param {boolean} [opcoes.semCusto] Concedida por uma habilidade "sem
 *   contabilizar em suas Manobras de Combate".
 */
export async function declararManobra(actor, chave, { semCusto = false } = {}) {
  const motivo = motivoManobraDeclarada(actor, chave, semCusto ? 0 : 1);
  if (motivo) return ui.notifications.warn(motivo);

  if (chave === "golpeOportuno") return golpeOportuno(actor, semCusto);

  if (!semCusto) {
    await registrarUsoManobra(actor, chave);
    await consumirManobraInimigo(actor);
  }
  if (chave === "resguardar") await combatantDoAtor(actor).setFlag("odrite", "resguardado", true);

  const anuncio = game.i18n.format(`ODRITE.ManobraDeclarada.${chave}.Anuncio`, {
    nome: actor.name,
    metros: metrosDaManobra(actor, chave)
  });
  return ChatMessage.create({
    content: `<p>${anuncio}${semCusto ? ` ${game.i18n.localize("ODRITE.ManobraDeclarada.SemCusto")}` : ""}</p>`,
    speaker: ChatMessage.getSpeaker({ actor })
  });
}

/** Desfaz um Resguardar marcado por engano. A Manobra volta pelos losangos. */
export async function encerrarResguardo(actor) {
  await combatantDoAtor(actor)?.setFlag("odrite", "resguardado", false);
}

async function golpeOportuno(actor, semManobra) {
  const armas = armasCorpoACorpo(actor);
  let escolhida = armas[0];

  if (armas.length > 1) {
    const id = await foundry.applications.api.DialogV2.wait({
      window: { title: game.i18n.localize("ODRITE.AcaoLivre.golpeOportuno") },
      content: `<p>${game.i18n.localize("ODRITE.ManobraDeclarada.EscolherArma")}</p>`,
      buttons: armas.map((i) => ({ action: i.id, label: i.name })),
      rejectClose: false,
      modal: true
    });
    escolhida = armas.find((i) => i.id === id);
  }
  if (!escolhida) return;

  const opcoes = { semManobra, oportuno: true };
  return escolhida.type === "arma"
    ? actor.rollAtaque(escolhida.id, null, opcoes)
    : actor.rollManobra(escolhida.id, null, opcoes);
}
