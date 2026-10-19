import { ODRITE } from "../config.mjs";

/**
 * Caixa de dificuldade das rolagens de d20.
 *
 * Toda rolagem roll-under passa por aqui antes de tocar no dado, para o
 * jogador declarar se a situação é Normal, Fácil, Muito Fácil, Difícil ou
 * Muito Difícil — e, quando nenhum degrau serve, digitar o modificador exato.
 *
 * A escolha vira um modificador rotulado como qualquer outro, então ela
 * aparece no card de chat ao lado de Fadiga e Condições, e a mesa consegue
 * auditar de onde saiu o Valor Alvo.
 */

const TEMPLATE = "systems/odrite/templates/apps/dificuldade.hbs";

const sinal = (valor) => (valor >= 0 ? `+${valor}` : `${valor}`);

/**
 * Abre a caixa e devolve os modificadores escolhidos.
 *
 * @param {object} opcoes
 * @param {string} opcoes.titulo          Nome do teste, no cabeçalho da janela.
 * @param {number} opcoes.alvo            Valor Alvo base, antes de tudo.
 * @param {string} [opcoes.atributoLabel] Nome do atributo testado.
 * @param {{label: string, valor: number}[]} opcoes.modificadores  O que o
 *   sistema já vai aplicar sozinho, só para exibição.
 * @param {boolean} [opcoes.obrigatorio] Rolagem que o personagem não escolheu
 *   fazer — resistir a um ferimento, a um veneno, a uma magia. Aqui não há
 *   Cancelar: desistir seria escapar da consequência. Fechar a janela vale
 *   como Normal.
 * @returns {Promise<{label: string, valor: number}[]|null>}  Modificadores a
 *   acrescentar, ou null se a rolagem foi cancelada.
 */
export async function escolherDificuldade({
  titulo,
  alvo,
  atributoLabel,
  modificadores = [],
  obrigatorio = false
}) {
  const alvoBase = alvo + modificadores.reduce((total, mod) => total + mod.valor, 0);

  const conteudo = await foundry.applications.handlebars.renderTemplate(TEMPLATE, {
    atributoLabel,
    alvo,
    alvoBase,
    modificadores: modificadores.map((mod) => ({
      label: mod.label,
      sinal: sinal(mod.valor),
      negativo: mod.valor < 0
    })),
    dificuldades: Object.entries(ODRITE.dificuldades).map(([chave, dif]) => ({
      chave,
      rotulo: game.i18n.localize(dif.rotulo),
      valor: dif.valor,
      sinal: dif.valor === 0 ? "—" : sinal(dif.valor),
      padrao: chave === "normal"
    }))
  });

  const botaoRolar = {
    action: "rolar",
    label: "ODRITE.Dificuldade.Rolar",
    icon: "fa-solid fa-dice-d20",
    default: true,
    callback: (event, button, dialog) => {
      const form = dialog.element;
      return {
        dificuldade: form.querySelector('input[name="dificuldade"]:checked')?.value ?? "normal",
        extra: Number(form.querySelector('input[name="extra"]')?.value) || 0
      };
    }
  };

  const escolha = await foundry.applications.api.DialogV2.wait({
    window: { title: titulo, icon: "fa-solid fa-dice-d20" },
    classes: ["odrite", "dialogo-dificuldade"],
    content: conteudo,
    buttons: obrigatorio
      ? [botaoRolar]
      : [botaoRolar, { action: "cancelar", label: "ODRITE.Dificuldade.Cancelar", icon: "fa-solid fa-xmark" }],
    // Fechar pelo X equivale a desistir numa rolagem opcional — uma ação
    // disparada por engano precisa ter saída. Na obrigatória vale como Normal,
    // porque a consequência acontece de qualquer jeito.
    rejectClose: false,
    render: (event, dialog) => ativarPrevisao(dialog.element, alvoBase)
  });

  if (!escolha || escolha === "cancelar") return obrigatorio ? [] : null;

  const extras = [];
  const dificuldade = ODRITE.dificuldades[escolha.dificuldade];
  if (dificuldade?.valor) {
    extras.push({ label: game.i18n.localize(dificuldade.rotulo), valor: dificuldade.valor });
  }
  if (escolha.extra) {
    extras.push({ label: game.i18n.localize("ODRITE.Dificuldade.ExtraLabel"), valor: escolha.extra });
  }
  return extras;
}

/**
 * Mantém o Valor Alvo final atualizado enquanto o jogador mexe nos controles.
 * É só conforto: a conta de verdade é refeita na rolagem.
 */
function ativarPrevisao(elemento, alvoBase) {
  const saida = elemento.querySelector("#odrite-alvo-final");
  if (!saida) return;

  const recalcular = () => {
    const degrau = Number(elemento.querySelector('input[name="dificuldade"]:checked')?.dataset.valor) || 0;
    const extra = Number(elemento.querySelector('input[name="extra"]')?.value) || 0;
    saida.textContent = alvoBase + degrau + extra;
  };

  for (const campo of elemento.querySelectorAll('input[name="dificuldade"], input[name="extra"]')) {
    campo.addEventListener("change", recalcular);
    campo.addEventListener("input", recalcular);
  }
  recalcular();
}
