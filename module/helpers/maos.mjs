/**
 * O que o personagem tem em cada mão.
 *
 * O estado mora no próprio item (`system.empunhado`), e só Armas e Escudos o
 * têm. Aqui ficam só as contas; quem grava e cobra a Manobra de sacar é
 * `alternarMao`, em combate.mjs.
 */

const MAOS = ["direita", "esquerda"];
const TIPOS_EMPUNHAVEIS = ["arma", "escudo"];

/** Valores aceitos por `system.empunhado`; vazio é item guardado. */
export const ESTADOS_EMPUNHADO = ["", ...MAOS, "ambas"];

/** Mãos ocupadas por um estado gravado. */
function maosDe(empunhado) {
  if (empunhado === "ambas") return [...MAOS];
  return empunhado ? [empunhado] : [];
}

/** Estado gravado que corresponde a uma lista de mãos. */
function estadoDe(maos) {
  return maos.length > 1 ? "ambas" : maos[0] ?? "";
}

/**
 * Se o item está pronto para uso. Só personagens controlam as mãos: o escudo
 * de um inimigo e qualquer equipamento vestido estão sempre em uso.
 * @param {Item} item
 * @returns {boolean}
 */
export function estaEmpunhado(item) {
  if (item.parent?.type !== "character" || !TIPOS_EMPUNHAVEIS.includes(item.type)) return true;
  return !!item.system.empunhado;
}

/**
 * Situação das duas mãos em relação a um item, para os botões da ficha.
 * @param {Item} item
 * @returns {{chave: string, label: string, ativa: boolean}[]}
 */
export function botoesDeMao(item) {
  const ocupadas = maosDe(item.system.empunhado);
  return MAOS.map((chave) => ({
    chave,
    label: game.i18n.localize(`ODRITE.Mao.${chave}`),
    ativa: ocupadas.includes(chave)
  }));
}

/**
 * Resultado de clicar numa mão de um item, sem gravar nada.
 *
 * Arma de 2 mãos entra e sai das duas juntas; a de "1 ou 2 mãos" liga e
 * desliga cada mão por conta própria; o resto ocupa uma só. O que estiver na
 * mão pedida é guardado.
 * @param {Actor} actor
 * @param {Item} item
 * @param {"direita"|"esquerda"} mao
 * @returns {{empunhado: string, updates: object[]}} Novo estado do item e as
 *   atualizações de todos os itens afetados, ele incluído.
 */
export function calcularTrocaDeMao(actor, item, mao) {
  const atuais = maosDe(item.system.empunhado);
  const tinha = atuais.includes(mao);
  const exigencia = item.type === "arma" ? item.system.maos : "1 mão";

  let novas;
  if (exigencia === "2 mãos") novas = tinha ? [] : [...MAOS];
  else if (exigencia === "1 ou 2 mãos") novas = tinha ? atuais.filter((m) => m !== mao) : [...atuais, mao];
  else novas = tinha ? [] : [mao];

  const empunhado = estadoDe(novas);
  const updates = [{ _id: item.id, "system.empunhado": empunhado }];

  for (const outro of actor.items) {
    if (outro.id === item.id || !TIPOS_EMPUNHAVEIS.includes(outro.type)) continue;
    const ocupadas = maosDe(outro.system.empunhado);
    const restantes = ocupadas.filter((m) => !novas.includes(m));
    if (restantes.length === ocupadas.length) continue;

    // Uma arma que exige as duas mãos não fica pendurada em uma só.
    const soltaTudo = outro.type === "arma" && outro.system.maos === "2 mãos";
    updates.push({ _id: outro.id, "system.empunhado": soltaTudo ? "" : estadoDe(restantes) });
  }

  return { empunhado, updates };
}
