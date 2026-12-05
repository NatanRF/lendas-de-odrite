import { ODRITE } from "../config.mjs";
import { campoFormula, migrarNumeroParaFormula } from "../helpers/formula.mjs";

const { StringField, NumberField, HTMLField, BooleanField, SchemaField } = foundry.data.fields;

export default class OdriteManobraData extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return {
      ofensiva: new BooleanField({ initial: true }),
      defensiva: new BooleanField({ initial: false }),

      // Qual Manobra Defensiva do livro esta manobra representa, para o
      // inimigo seguir a mesma mecânica do personagem. Vazio mantém a defesa
      // genérica: anula o dano e só é anunciada.
      tipoDefesa: new StringField({
        required: true, blank: true, initial: "",
        choices: ["", "esquivar", "aparar"]
      }),

      // Manobra que é conjuração travestida de ataque (o toque amaldiçoado de
      // um cultista, o sopro arcano de uma criatura). Escudo e armadura não
      // param Essência, então Bloquear e Mitigar saem das opções do alvo.
      danoDeConjuracao: new BooleanField({ initial: false }),

      // Manobra que representa uma arma empunhada: é esta Durabilidade que
      // Aparar consome. Zero significa ataque natural, que não se desgasta.
      durabilidade: new SchemaField({
        value: new NumberField({ required: true, integer: true, min: 0, initial: 0 }),
        max: new NumberField({ required: true, integer: true, min: 0, initial: 0 })
      }),

      tipoAtaque: new StringField({
        required: true,
        choices: Object.keys(ODRITE.tiposAtaque),
        initial: "corpoACorpo"
      }),
      dano: campoFormula("1"),

      // Inimigos que não escolhem como atacam: a manobra entra na tabela de
      // sorteio no resultado indicado. Zero significa fora da tabela, e o dado
      // usado é o maior resultado cadastrado (quatro ataques → d4).
      sorteio: new NumberField({ required: true, integer: true, min: 0, initial: 0 }),

      custo: new NumberField({ required: true, integer: true, min: 0, initial: 1 }),
      propriedade: new StringField({ initial: "" }),
      descricao: new HTMLField()
    };
  }

  /**
   * Até a 0.5.0 o dano era um inteiro; agora é uma fórmula.
   * @override
   */
  static migrateData(source) {
    migrarNumeroParaFormula(source, "dano");
    return super.migrateData(source);
  }

  prepareDerivedData() {
    super.prepareDerivedData();

    // Manobra que é conjuração travestida de ataque rola sob Conjuração, não
    // sob o atributo físico do alcance. Sem isso o atributo de Conjuração de
    // um inimigo conjurador não servia para nada: o Abridor de Portais tinha
    // Conjuração 16 e acertava a Lança da fenda com a Agilidade 10.
    this.atributo = this.danoDeConjuracao
      ? "conjuracao"
      : ODRITE.atributoPorTipoAtaque[this.tipoAtaque] ?? "forca";
  }
}
