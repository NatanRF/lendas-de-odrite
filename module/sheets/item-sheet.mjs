import { ODRITE } from "../config.mjs";

const { HandlebarsApplicationMixin } = foundry.applications.api;
const { ItemSheetV2 } = foundry.applications.sheets;

export default class OdriteItemSheet extends HandlebarsApplicationMixin(ItemSheetV2) {
  static DEFAULT_OPTIONS = {
    classes: ["odrite", "sheet", "item"],
    tag: "form",
    position: { width: 480, height: "auto" },
    window: { resizable: true },
    form: { submitOnChange: true, closeOnSubmit: false },
    actions: {
      editImage: OdriteItemSheet.#editImage
    }
  };

  static PARTS = {
    form: {
      template: "systems/odrite/templates/item/item-sheet.hbs",
      scrollable: [".corpo-item"]
    }
  };

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    context.item = this.item;
    context.system = this.item.system;
    context.tipo = this.item.type;
    context.empunhaduras = ODRITE.empunhaduras;
    context.classes = ODRITE.classes;
    context.racas = ODRITE.racas;
    context.categoriasArma = ODRITE.categoriasArma;
    context.atributosChaves = Object.entries(ODRITE.atributos).map(([chave, label]) => ({
      chave,
      label: game.i18n.localize(label)
    }));
    context.condicoesNomeadas = Object.entries(ODRITE.condicoesNomeadas).map(([chave, label]) => ({
      chave,
      label: game.i18n.localize(label)
    }));
    context.tiposMunicao = Object.entries(ODRITE.tiposMunicao).map(([chave, label]) => ({
      chave,
      label: game.i18n.localize(label)
    }));
    context.acoesLivres = Object.entries(ODRITE.acoesLivres).map(([chave, label]) => ({
      chave,
      label: game.i18n.localize(label)
    }));
    context.animacoes = Object.entries(ODRITE.animacoesConjuracao).map(([chave, preset]) => ({
      chave,
      label: game.i18n.localize(preset.rotulo)
    }));
    context.consumiveis = Object.entries(ODRITE.consumiveis).map(([chave, label]) => ({
      chave,
      label: game.i18n.localize(label)
    }));
    context.efeitosConjuracao = Object.entries(ODRITE.efeitosConjuracao).map(([chave, label]) => ({
      chave,
      label: game.i18n.localize(label)
    }));
    context.tiposAtaque = Object.entries(ODRITE.tiposAtaque).map(([chave, label]) => ({
      chave,
      label: game.i18n.localize(label)
    }));
    return context;
  }

  static #editImage(event, target) {
    const fp = new FilePicker({
      type: "image",
      current: this.item.img,
      callback: (path) => this.item.update({ img: path })
    });
    return fp.browse();
  }
}
