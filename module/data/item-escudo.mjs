import { ESTADOS_EMPUNHADO } from "../helpers/maos.mjs";

const { SchemaField, NumberField, StringField } = foundry.data.fields;

export default class OdriteEscudoData extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return {
      tipo: new StringField({ initial: "" }),
      preco: new NumberField({ required: true, integer: true, min: 0, initial: 0 }),
      forcaMinima: new NumberField({ required: true, integer: true, min: 0, initial: 0 }),
      penalidade: new NumberField({ required: true, integer: true, min: 0, initial: 0 }),
      // Em que mão o escudo está agora; vazio é guardado.
      empunhado: new StringField({ initial: "", blank: true, choices: ESTADOS_EMPUNHADO }),
      durabilidade: new SchemaField({
        value: new NumberField({ required: true, integer: true, min: 0, initial: 10 }),
        max: new NumberField({ required: true, integer: true, min: 0, initial: 10 })
      })
    };
  }

  /**
   * Item que chega a uma ficha chega guardado, pela mesma razão das armas.
   * @override
   */
  async _preCreate(data, options, user) {
    const result = await super._preCreate(data, options, user);
    if (result === false) return false;
    if (this.empunhado) this.parent.updateSource({ "system.empunhado": "" });
  }
}
