import { ODRITE } from "../config.mjs";
import { campoFormula, migrarNumeroParaFormula } from "../helpers/formula.mjs";
import { ESTADOS_EMPUNHADO } from "../helpers/maos.mjs";

const { SchemaField, NumberField, StringField, BooleanField } = foundry.data.fields;

export default class OdriteArmaData extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return {
      tipoAtaque: new StringField({
        required: true,
        choices: Object.keys(ODRITE.tiposAtaque),
        initial: "corpoACorpo"
      }),
      categoria: new StringField({
        required: true,
        choices: ODRITE.categoriasArma,
        initial: ODRITE.categoriasArma[0]
      }),
      dano: campoFormula("1"),
      propriedade: new StringField({ initial: "" }),
      // Qual projétil a arma gasta ao disparar; vazio significa que não usa.
      tipoMunicao: new StringField({
        initial: "",
        blank: true,
        choices: ["", ...Object.keys(ODRITE.tiposMunicao)]
      }),
      exigeRecarga: new BooleanField({ initial: false }),
      carregada: new BooleanField({ initial: true }),
      preco: new NumberField({ required: true, integer: true, min: 0, initial: 0 }),
      forcaMinima: new NumberField({ required: true, integer: true, min: 0, initial: 0 }),
      alcance: new StringField({ initial: "" }),
      maos: new StringField({
        required: true,
        choices: ODRITE.empunhaduras,
        initial: "1 mão"
      }),
      // Em que mão a arma está agora; vazio é guardada.
      empunhado: new StringField({ initial: "", blank: true, choices: ESTADOS_EMPUNHADO }),
      durabilidade: new SchemaField({
        value: new NumberField({ required: true, integer: true, min: 0, initial: 6 }),
        max: new NumberField({ required: true, integer: true, min: 0, initial: 6 })
      })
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

  /**
   * Item que chega a uma ficha chega guardado: a cópia de uma arma empunhada
   * por outro personagem disputaria a mão com o que o dono novo já segura.
   * @override
   */
  async _preCreate(data, options, user) {
    const result = await super._preCreate(data, options, user);
    if (result === false) return false;
    if (this.empunhado) this.parent.updateSource({ "system.empunhado": "" });
  }

  /**
   * Mudar quantas mãos a arma exige invalida a pegada atual.
   * @override
   */
  async _preUpdate(changes, options, user) {
    const result = await super._preUpdate(changes, options, user);
    if (result === false) return false;
    const maos = changes.system?.maos;
    if (maos !== undefined && maos !== this.maos && this.empunhado) changes.system.empunhado = "";
  }

  prepareDerivedData() {
    super.prepareDerivedData();
    this.atributo = ODRITE.atributoPorTipoAtaque[this.tipoAtaque] ?? "forca";
    this.usaMunicao = !!this.tipoMunicao;
  }
}
