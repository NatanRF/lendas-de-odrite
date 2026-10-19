import { ODRITE, migrarNomeDeRaca } from "../config.mjs";

const { StringField, NumberField, BooleanField, HTMLField, ArrayField } = foundry.data.fields;

export default class OdriteHabilidadeData extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return {
      tipo: new StringField({
        required: true,
        choices: Object.keys(ODRITE.tiposHabilidade),
        initial: "passiva"
      }),
      classe: new StringField({ initial: "", blank: true, choices: ["", ...ODRITE.classes] }),
      origem: new StringField({
        required: true,
        choices: ["classe", "raca"],
        initial: "classe"
      }),
      raca: new StringField({ initial: "", blank: true, choices: ["", ...ODRITE.racas] }),
      categoria: new StringField({
        required: true,
        choices: Object.keys(ODRITE.categoriasHabilidade),
        initial: "lista"
      }),
      descricao: new HTMLField(),

      // Maestria com Armas: bônus no valor alvo dos testes de acerto feitos
      // com armas das categorias escolhidas. O valor fica configurável para
      // atender outra habilidade que conceda um bônus diferente de +1; zero
      // significa que a habilidade não concede maestria nenhuma.
      bonusAcertoValor: new NumberField({ required: true, integer: true, initial: 0 }),
      bonusAcertoCategorias: new ArrayField(new StringField({ choices: ODRITE.categoriasArma })),

      // Abençoar Escudo / Abençoar Armadura: enquanto a habilidade estiver
      // mantida, o equipamento indicado perde só metade da Durabilidade que
      // perderia. Vazio significa que a habilidade não reduz desgaste.
      reduzDesgaste: new StringField({ required: true, blank: true, initial: "", choices: ["", "escudo", "armadura"] }),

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

      // Habilidades do tipo "faça X uma vez por rodada sem contabilizar em
      // suas Manobras de Combate": o saldo é reposto a cada rodada.
      concedeAcaoLivre: new BooleanField({ initial: false }),
      acaoLivreTipo: new StringField({
        required: true,
        initial: "qualquer",
        choices: Object.keys(ODRITE.acoesLivres)
      }),
      acaoLivrePorRodada: new NumberField({ required: true, integer: true, min: 1, initial: 1 })
    };
  }

  /**
   * Povo renomeado. Como em `actor-character.mjs`, tem que ser na limpeza do
   * dado: `raca` é restrito por `choices`, e uma habilidade racial recusada
   * derruba junto a ficha que a carrega.
   * @override
   */
  static migrateData(source) {
    migrarNomeDeRaca(source, "raca");
    return super.migrateData(source);
  }
}
