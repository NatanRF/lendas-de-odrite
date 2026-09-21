import { ODRITE } from "../config.mjs";
import { campoFormula, migrarNumeroParaFormula } from "../helpers/formula.mjs";

const { StringField, NumberField, BooleanField, HTMLField } = foundry.data.fields;

export default class OdriteMagiaData extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return {
      caminho: new StringField({ initial: "" }),
      duracao: new StringField({
        required: true,
        initial: "instantaneo",
        choices: Object.keys(ODRITE.duracoesMagia)
      }),
      alcance: new StringField({ initial: "" }),
      dano: campoFormula("0"),
      // Vitalidade restaurada no alvo. Uma conjuração com cura conta como
      // "conjuração de cura" para o benefício da Devoção a Vimera.
      cura: campoFormula("0"),
      descricao: new HTMLField(),

      // Define o que fazer com o valor de Dano. "direto" é o caso comum: o
      // alvo simplesmente sofre. Os demais desviam o número para outro
      // mecanismo, e nesses casos a conjuração não causa dano ao ser lançada.
      efeito: new StringField({
        required: true,
        initial: "direto",
        choices: Object.keys(ODRITE.efeitosConjuracao)
      }),
      // Só para efeito "resistido": qual atributo o alvo testa para escapar.
      atributoResistencia: new StringField({
        initial: "",
        blank: true,
        choices: ["", ...Object.keys(ODRITE.atributos)]
      }),
      // Só para efeito "bonusDano": a quais ataques do conjurador o bônus se
      // soma. Vazio vale para qualquer tipo.
      bonusTipoAtaque: new StringField({
        initial: "",
        blank: true,
        choices: ["", ...Object.keys(ODRITE.tiposAtaque)]
      }),

      // Preset visual tocado pelo Sequencer, se ele estiver instalado. Vazio
      // significa conjuração sem animação; não afeta regra nenhuma.
      animacao: new StringField({
        initial: "",
        blank: true,
        choices: ["", ...Object.keys(ODRITE.animacoesConjuracao)]
      }),

      concedeCondicao: new BooleanField({ initial: false }),
      condicaoNome: new StringField({ initial: "" }),
      condicaoValor: new NumberField({ required: true, integer: true, initial: 2 }),
      condicaoEscopo: new StringField({
        required: true,
        initial: "qualquer",
        choices: ["qualquer", "ataque", "manobra", "conjuracao", "atributo"]
      }),
      condicaoAtributoEspecifico: new StringField({ initial: "", blank: true, choices: ["", ...Object.keys(ODRITE.atributos)] }),
      condicaoDuracaoRodadas: new NumberField({ required: true, integer: true, min: 1, initial: 1 }),
      condicaoPermanente: new BooleanField({ initial: false }),
      condicaoAlvo: new StringField({ required: true, initial: "lancador", choices: ["lancador", "alvo"] })
    };
  }

  /**
   * Até a 0.5.0 dano e cura eram números inteiros. Agora são fórmulas, para
   * conjurações como Lança de Fogo poderem causar "d6" em vez de um valor fixo.
   * @override
   */
  static migrateData(source) {
    migrarNumeroParaFormula(source, "dano", "cura");
    return super.migrateData(source);
  }
}
