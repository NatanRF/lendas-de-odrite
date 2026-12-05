/**
 * Sincroniza itens já embutidos em fichas com os valores do compêndio.
 *
 * Um item copiado para um ator é um documento independente: mudar o compêndio
 * depois não altera a cópia. Vários campos mecânicos foram acrescentados ao
 * conteúdo depois que as fichas já existiam — o Dano das conjurações, a função
 * dos elixires, a potência dos kits e a mecânica das Manobras Defensivas de
 * inimigo — e sem esta sincronização as cópias antigas continuam inertes.
 *
 * A migração é conservadora de propósito: só preenche campo que ainda está no
 * padrão antigo. Um item que o mestre ajustou à mão fica intacto.
 */

import { ODRITE } from "../config.mjs";

// Subir este número faz a migração rodar de novo em mundos já atualizados.
const VERSAO_CONTEUDO = 9;

/**
 * Reequilíbrio: toda arma passou a causar 2 pontos a mais.
 *
 * O valor novo foi gravado no compêndio, mas arma já embarcada numa ficha é
 * cópia independente e não acompanha — por isso a soma precisa alcançar as
 * mochilas dos personagens aqui.
 *
 * É a única regra desta migração que **não** é idempotente: rodar duas vezes
 * somaria 4. A trava é a versão do conteúdo, que só deixa a migração rodar
 * uma vez por mundo. Por isso o número acima não pode ser subido sem antes
 * tirar esta regra daqui.
 */
const BONUS_DANO_ARMA = 2;

/** Soma um valor fixo a uma fórmula de dano, seja ela número ou expressão. */
function somarAoDano(formula, bonus) {
  const texto = String(formula ?? "").trim();
  if (!texto) return String(bonus);
  const numero = Number(texto);
  return Number.isFinite(numero) ? String(numero + bonus) : `${texto} + ${bonus}`;
}

/**
 * Povos que mudaram de nome.
 *
 * Trabalho dividido em duas etapas, e as duas são necessárias:
 *
 * 1. `migrateData` nos modelos (actor-character e item-habilidade) troca o
 *    nome durante a limpeza do dado. É o que faz a ficha antiga **carregar**:
 *    o campo é restrito por `choices` e um valor fora da lista derruba o
 *    documento inteiro antes de qualquer hook rodar.
 * 2. Esta etapa grava a troca de volta no banco. Sem ela a ficha carregaria
 *    para sempre pela conversão em memória, com o nome antigo ainda no disco.
 *
 * Como a etapa 1 já rodou quando esta aqui começa, não adianta procurar o
 * nome antigo: ele não existe mais em memória. O alvo são os povos que *são*
 * destino de uma renomeação — reescrevê-los com o próprio valor materializa
 * no disco o que hoje só existe depois da conversão. A gravação é inofensiva
 * para quem já estava correto e roda uma vez só, presa à versão do conteúdo.
 */
const RACAS_DESTINO = new Set(Object.values(ODRITE.racasRenomeadas));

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
        ? { "system.bonusAcertoValor": r.bonusAcertoValor } : null),
      // Abençoar Escudo/Armadura: vazio é o padrão de quem nunca teve o campo.
      (a, r) => (!a.reduzDesgaste && r.reduzDesgaste
        ? { "system.reduzDesgaste": r.reduzDesgaste } : null)
    ]
  }
};

/** Descrição vazia pode ser preenchida sem risco: não havia nada para perder. */
const descricaoDefasada = (a, r) =>
  !String(a.descricao ?? "").trim() && String(r.descricao ?? "").trim()
    ? { "system.descricao": r.descricao } : null;

/**
 * Manobras não vivem num compêndio de itens: estão embutidas nos atores do
 * Bestiário. A referência de cada uma é a manobra de mesmo nome dentro do
 * inimigo de mesmo nome.
 */
const PACK_BESTIARIO = "odrite.bestiario";

const REGRAS_MANOBRA = [
  // Qual Manobra Defensiva do livro a manobra representa. Vazio é o padrão de
  // quem foi copiado antes do campo existir — e deixava Esquivar anular o dano
  // sem teste e Aparar valer contra ataque à distância.
  (a, r) => (!a.tipoDefesa && r.tipoDefesa ? { "system.tipoDefesa": r.tipoDefesa } : null),

  // Durabilidade da arma empunhada, que antes só existia no texto.
  (a, r) => (!(a.durabilidade?.max) && r.durabilidade?.max
    ? {
        "system.durabilidade.value": r.durabilidade.value,
        "system.durabilidade.max": r.durabilidade.max
      }
    : null),

  // Resultado no dado do ataque sorteado (Drashkar).
  (a, r) => (!a.sorteio && r.sorteio ? { "system.sorteio": r.sorteio } : null)
];

/**
 * Inimigo que não está no Bestiário não tem referência, mas uma manobra
 * chamada exatamente "Esquivar" ou "Aparar" é a Manobra Defensiva do livro —
 * sem isso ela anularia o dano sem teste nenhum.
 */
const TIPO_DEFESA_POR_NOME = { esquivar: "esquivar", aparar: "aparar" };

const tipoDefesaPeloNome = (item) =>
  TIPO_DEFESA_POR_NOME[item.name.trim().toLowerCase()] ?? null;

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

  // Bestiário: mapa de nome do inimigo → (nome da manobra → system).
  const manobrasDoBestiario = new Map();
  const packBestiario = game.packs.get(PACK_BESTIARIO);
  if (packBestiario) {
    for (const inimigo of await packBestiario.getDocuments()) {
      manobrasDoBestiario.set(
        inimigo.name,
        new Map(inimigo.items.filter((i) => i.type === "manobra").map((i) => [i.name, i.system]))
      );
    }
  }

  const detalhes = [];
  let atoresTocados = 0;
  let itensTocados = 0;

  for (const actor of atoresDoMundo()) {
    // Um item pode ser tocado por mais de uma regra (renomeação de povo e
    // sincronização de campos), então as atualizações são acumuladas por id
    // em vez de empilhadas — `updateEmbeddedDocuments` não aceita o mesmo
    // documento duas vezes na mesma chamada.
    const porItem = new Map();
    const anotar = (item, update) => {
      if (!Object.keys(update).length) return;
      const atual = porItem.get(item.id) ?? {};
      porItem.set(item.id, { ...atual, ...update });
      detalhes.push(`${actor.name} — ${item.name}: ${Object.keys(update).join(", ")}`);
    };

    const manobrasRef = manobrasDoBestiario.get(actor.name);
    let tocado = false;

    // Povo renomeado: fixa no disco o nome que hoje só existe após a
    // conversão feita em migrateData.
    const raca = actor.system?.detalhes?.raca;
    if (RACAS_DESTINO.has(raca)) {
      tocado = true;
      detalhes.push(`${actor.name} — povo gravado como ${raca}`);
      if (!simular) await actor.update({ "system.detalhes.raca": raca });
    }

    for (const item of actor.items) {
      // A habilidade racial guarda o mesmo nome e precisa do mesmo tratamento,
      // então é resolvida antes das regras de compêndio.
      if (RACAS_DESTINO.has(item.system?.raca)) {
        anotar(item, { "system.raca": item.system.raca });
      }

      // Reequilíbrio das armas. Roda uma vez só, presa à versão do conteúdo.
      if (item.type === "arma") {
        anotar(item, { "system.dano": somarAoDano(item.system.dano, BONUS_DANO_ARMA) });
      }

      if (item.type === "manobra") {
        const update = {};
        const ref = manobrasRef?.get(item.name);

        if (ref) {
          for (const campo of [...REGRAS_MANOBRA, descricaoDefasada]) {
            Object.assign(update, campo(item.system, ref) ?? {});
          }
        } else if (!item.system.tipoDefesa && item.system.defensiva) {
          // Sem referência no Bestiário, o nome é a única pista confiável.
          const porNome = tipoDefesaPeloNome(item);
          if (porNome) update["system.tipoDefesa"] = porNome;
        }

        anotar(item, update);
        continue;
      }

      const regra = REGRAS[item.type];
      const ref = referencias[item.type]?.get(item.name);
      if (!regra || !ref) continue;

      const update = {};
      for (const campo of [...regra.campos, descricaoDefasada]) {
        Object.assign(update, campo(item.system, ref) ?? {});
      }
      anotar(item, update);
    }

    if (porItem.size) {
      tocado = true;
      itensTocados += porItem.size;
      if (!simular) {
        const updates = [...porItem].map(([_id, update]) => ({ _id, ...update }));
        await actor.updateEmbeddedDocuments("Item", updates);
      }
    }

    if (tocado) atoresTocados += 1;
  }

  // Armas soltas no diretório de itens não pertencem a ator nenhum, então o
  // laço acima não as alcança — mas vão parar numa mochila mais cedo ou mais
  // tarde e precisam do mesmo reequilíbrio.
  for (const item of game.items.filter((i) => i.type === "arma")) {
    const dano = somarAoDano(item.system.dano, BONUS_DANO_ARMA);
    itensTocados += 1;
    detalhes.push(`(diretório) ${item.name}: dano ${item.system.dano} → ${dano}`);
    if (!simular) await item.update({ "system.dano": dano });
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
