import { ODRITE } from "../config.mjs";
import { campoFormula, migrarNumeroParaFormula } from "../helpers/formula.mjs";

const { StringField, NumberField, HTMLField, BooleanField } = foundry.data.fields;

export default class OdriteManobraData extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return {
      ofensiva: new BooleanField({ initial: true }),
      defensiva: new BooleanField({ initial: false }),
      tipoAtaque: new StringField({
        required: true,
        choices: Object.keys(ODRITE.tiposAtaque),
        initial: "corpoACorpo"
      }),
      dano: campoFormula("1"),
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
    this.atributo = ODRITE.atributoPorTipoAtaque[this.tipoAtaque] ?? "forca";
  }
}
