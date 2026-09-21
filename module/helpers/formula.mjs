const { StringField } = foundry.data.fields;

/**
 * Campo de valor que aceita tanto um número fixo ("3") quanto uma fórmula de
 * dados ("d4", "2d6+1"), incluindo referências ao ator ("d4 + @atributos.conjuracao.value").
 *
 * A validação acontece ao salvar, para uma fórmula inválida ser recusada na
 * ficha em vez de estourar no meio de um ataque.
 * @param {string} [initial]
 */
export function campoFormula(initial = "0") {
  return new StringField({
    required: true,
    blank: true,
    initial,
    // O DataField só entende `false` ou uma exceção como reprovação — devolver
    // a mensagem como string passaria batido e gravaria a fórmula quebrada.
    validate: (valor) => {
      if (!valor?.trim()) return;
      if (!Roll.validate(valor)) throw new Error(game.i18n.localize("ODRITE.Formula.Invalida"));
    }
  });
}

/**
 * Resolve uma fórmula de dano ou cura num número.
 *
 * Todo o resto do sistema opera sobre números — dobrar na Ressonância, somar o
 * bônus do Pacto, tirar metade no Esquivar, descontar da Durabilidade. Por
 * isso a fórmula é resolvida uma única vez, na origem, e só o número circula.
 *
 * Valores fixos não geram rolagem nem mensagem: só o que tem dado é anunciado,
 * para o jogador conferir de onde veio o número.
 *
 * @param {string|number} formula
 * @param {Actor} [actor] Origem dos dados de rolagem (@atributos...).
 * @param {object} [opcoes]
 * @param {string} [opcoes.rotulo] Texto do card no chat.
 * @returns {Promise<number>}
 */
export async function rolarValor(formula, actor, { rotulo } = {}) {
  const texto = String(formula ?? "").trim();
  if (!texto) return 0;

  const fixo = Number(texto);
  if (Number.isFinite(fixo)) return Math.max(0, Math.trunc(fixo));

  const roll = await new Roll(texto, actor?.getRollData() ?? {}).evaluate();
  const total = Math.max(0, roll.total);

  await ChatMessage.create({
    content: `<p>${game.i18n.format("ODRITE.Formula.Resultado", {
      rotulo: rotulo ?? game.i18n.localize("ODRITE.Dano"),
      formula: texto,
      total
    })}</p>`,
    speaker: actor ? ChatMessage.getSpeaker({ actor }) : undefined,
    rolls: [roll]
  });

  return total;
}

/**
 * Converte um valor numérico gravado por versões anteriores na fórmula
 * equivalente. Usado pelos `migrateData` dos itens que têm dano ou cura.
 * @param {object} source
 * @param {...string} campos
 */
export function migrarNumeroParaFormula(source, ...campos) {
  for (const campo of campos) {
    if (typeof source?.[campo] === "number") source[campo] = String(source[campo]);
  }
}
