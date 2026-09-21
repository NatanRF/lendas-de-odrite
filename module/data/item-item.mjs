import { ODRITE } from "../config.mjs";

const { NumberField, StringField, HTMLField } = foundry.data.fields;

export default class OdriteItemData extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return {
      quantidade: new NumberField({ required: true, integer: true, min: 0, initial: 1 }),
      preco: new NumberField({ required: true, integer: true, min: 0, initial: 0 }),
      descricao: new HTMLField(),
      slotEspecial: new StringField({
        initial: "",
        blank: true,
        choices: ["", "aljava", "cantil", "algibeira"]
      }),
      capacidade: new NumberField({ required: true, integer: true, min: 0, initial: 0 }),

      // Itens com mecânica própria. "potencia" é o número que a função usa:
      // Vitalidade adicional de um Kit Medicinal no Descanso, ou quanto um
      // elixir restaura/remove ao ser consumido.
      funcao: new StringField({
        required: true,
        initial: "",
        blank: true,
        choices: ["", "kitMedicinal", "kitReparo", "municao", ...Object.keys(ODRITE.consumiveis)]
      }),
      potencia: new NumberField({ required: true, integer: true, min: 0, initial: 0 }),

      // Projétil que a pilha representa. Ao entrar na mochila, a quantidade é
      // transferida para o estoque do personagem e o item se esgota.
      tipoMunicao: new StringField({
        initial: "",
        blank: true,
        choices: ["", ...Object.keys(ODRITE.tiposMunicao)]
      })
    };
  }
}
