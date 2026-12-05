import { coletarModificadores } from "./condicoes.mjs";
import { combatantDoAtor } from "./combatentes.mjs";
import { gravar } from "./mestre.mjs";
import { escolherDificuldade } from "../apps/dificuldade.mjs";

const CHAT_TEMPLATE = "systems/odrite/templates/chat/roll-card.hbs";

function formatarSinal(valor) {
  return valor >= 0 ? `+${valor}` : `${valor}`;
}

/**
 * Julga os dados de um teste e publica o card.
 * @param {object} teste O que não muda quando um dado é rolado de novo.
 * @param {{principal: number, secundario: number|null}} dados
 * @param {Roll[]} rolls Só os dados rolados agora, para a animação.
 */
async function publicarTeste(teste, { principal, secundario }, rolls) {
  const { card, garantido, testeDeAcerto, actor } = teste;
  const sucesso = garantido || principal <= card.alvoEfetivo;
  const acertoAbsoluto = testeDeAcerto && principal === 1;
  const falhaAbsoluta = testeDeAcerto && principal === 20 && !garantido;

  const content = await foundry.applications.handlebars.renderTemplate(CHAT_TEMPLATE, {
    ...card,
    resultadoPrincipal: principal,
    sucesso,
    acertoAbsoluto,
    falhaAbsoluta,
    resultadoSecundario: secundario,
    beneficio: secundario === 1
  });

  const chatMessage = await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content,
    rolls,
    sound: CONFIG.sounds.dice
  });

  return {
    chatMessage,
    sucesso,
    acertoAbsoluto,
    falhaAbsoluta,
    acertou: testeDeAcerto ? (sucesso || acertoAbsoluto) && !falhaAbsoluta : sucesso,
    resultadoPrincipal: principal,
    resultadoSecundario: secundario,
    alvoEfetivo: card.alvoEfetivo,
    teste
  };
}

/**
 * Rola de novo um só dado de um teste já feito, com o mesmo Valor Alvo.
 * @param {object} resultado Devolvido por `rolarTesteRollUnder`.
 * @param {"principal"|"secundario"} dado
 * @param {string} motivo Quem concedeu a rolagem, para o título do card.
 */
export async function rolarNovamente(resultado, dado, motivo) {
  const { teste } = resultado;
  const roll = await new Roll(`1d${dado === "principal" ? 20 : teste.dadoSecundarioFaces}`).evaluate();
  const dados = { principal: resultado.resultadoPrincipal, secundario: resultado.resultadoSecundario };
  dados[dado] = roll.total;

  return publicarTeste(
    { ...teste, card: { ...teste.card, titulo: `${motivo}: ${teste.card.titulo}` } }, dados, [roll]
  );
}

/**
 * Rola um teste "roll-under": 1d20 deve resultar em valor <= alvo para ser sucesso.
 * Opcionalmente rola um dado secundário (treinamento/refinamento) que concede
 * um benefício quando o resultado é exatamente 1.
 *
 * @param {object} options
 * @param {string} options.titulo        Título exibido no card de chat.
 * @param {number} options.alvo          Valor do atributo usado como alvo.
 * @param {string} [options.atributoLabel] Nome do atributo, para exibição.
 * @param {{label: string, valor: number}[]} [options.modificadores] Modificadores já
 *   rotulados conhecidos pelo chamador (ex: Fadiga, Penalidade de Armadura).
 * @param {string} [options.tipoTeste] "atributo" | "ataque" | "manobra" | "conjuracao" —
 *   usado só para casar o escopo das Condições ativas do ator.
 * @param {string} [options.atributoChave] Chave do atributo testado (ex: "forca"),
 *   usada pro escopo "atributo" das Condições.
 * @param {number} [options.dadoSecundarioFaces] Faces do dado secundário (ex: 6, 12).
 * @param {string} [options.dadoSecundarioLabel] Rótulo do dado secundário (Treinamento/Refinamento).
 * @param {boolean} [options.testeDeAcerto] Se true, marca resultado natural 1 no d20 como
 *   Acerto Absoluto e resultado natural 20 como Falha Absoluta.
 * @param {boolean} [options.semDialogo] Pula a caixa de dificuldade por
 *   completo.
 * @param {boolean} [options.obrigatorio] Rolagem reativa (resistir a um
 *   ferimento, a um veneno, a uma magia): a caixa aparece para definir a
 *   dificuldade, mas sem Cancelar — e portanto nunca devolve null.
 * @param {() => Promise<void>} [options.antesDeRolar] Roda depois da caixa ser
 *   confirmada e antes do dado. É onde entra a cobrança de recursos de quem
 *   só pode pagar quando a rolagem é certa.
 * @param {Actor} options.actor
 * @returns {Promise<{chatMessage: ChatMessage, sucesso: boolean, acertoAbsoluto: boolean, falhaAbsoluta: boolean, acertou: boolean, resultadoPrincipal: number, resultadoSecundario: number|null, alvoEfetivo: number, teste: object}|null>}
 *   null quando a caixa de dificuldade foi cancelada.
 */
export async function rolarTesteRollUnder({
  titulo,
  alvo,
  atributoLabel,
  modificadores = [],
  tipoTeste,
  atributoChave,
  dadoSecundarioFaces,
  dadoSecundarioLabel,
  testeDeAcerto = false,
  semDialogo = false,
  obrigatorio = false,
  antesDeRolar,
  actor
}) {
  const modificadoresFinais = [...modificadores];

  // Debilitado é consumível, então só é lido aqui: gastar a flag antes de
  // saber se a rolagem vai acontecer perderia o efeito num cancelamento.
  const combatant = actor ? combatantDoAtor(actor) : null;
  const debilitado = !!combatant?.getFlag("odrite", "debilitado");
  if (debilitado) {
    modificadoresFinais.push({ label: game.i18n.localize("ODRITE.Combate.Debilitado"), valor: -4 });
  }

  if (actor) {
    modificadoresFinais.push(...coletarModificadores(actor, { tipoTeste, atributoChave }));
  }

  // A caixa recebe a conta já montada e devolve o que o jogador acrescentou.
  if (!semDialogo) {
    const escolhidos = await escolherDificuldade({
      titulo,
      alvo,
      atributoLabel,
      modificadores: modificadoresFinais,
      obrigatorio
    });
    if (escolhidos === null) return null;
    modificadoresFinais.push(...escolhidos);
  }

  // Daqui para baixo a rolagem é certa, então os consumíveis podem ser gastos.
  if (debilitado) await gravar(combatant, { "flags.odrite.debilitado": false });
  if (antesDeRolar) await antesDeRolar();

  const penalidadeTotal = modificadoresFinais.reduce((total, mod) => total + mod.valor, 0);
  const alvoEfetivo = alvo + penalidadeTotal;

  const rollPrincipal = await new Roll("1d20").evaluate();

  // Sussurros do Pacto (Oferta 10): sucesso automático no próximo teste,
  // qualquer que seja ele — o dado ainda é rolado e exibido.
  const garantido = !!actor?.getFlag("odrite", "sucessoAutomaticoProximoTeste");
  if (garantido) await gravar(actor, { "flags.odrite.sucessoAutomaticoProximoTeste": false });

  const rolls = [rollPrincipal];
  let secundario = null;
  if (dadoSecundarioFaces) {
    const rollSecundario = await new Roll(`1d${dadoSecundarioFaces}`).evaluate();
    rolls.push(rollSecundario);
    secundario = rollSecundario.total;
  }

  const card = {
    titulo,
    atributoLabel,
    alvo,
    modificadores: modificadoresFinais.map((mod) => ({ label: mod.label, sinal: formatarSinal(mod.valor) })),
    alvoEfetivo,
    dadoSecundarioLabel
  };
  return publicarTeste(
    { card, garantido, testeDeAcerto, dadoSecundarioFaces, actor },
    { principal: rollPrincipal.total, secundario },
    rolls
  );
}
