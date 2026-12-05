import { ODRITE } from "./config.mjs";
import OdriteActor from "./documents/actor.mjs";
import OdriteCombat from "./documents/combat.mjs";
import OdriteCharacterData from "./data/actor-character.mjs";
import OdriteInimigoData from "./data/actor-inimigo.mjs";
import OdriteArmaData from "./data/item-arma.mjs";
import OdriteArmaduraData from "./data/item-armadura.mjs";
import OdriteEscudoData from "./data/item-escudo.mjs";
import OdriteMagiaData from "./data/item-magia.mjs";
import OdriteHabilidadeData from "./data/item-habilidade.mjs";
import OdriteItemData from "./data/item-item.mjs";
import OdriteManobraData from "./data/item-manobra.mjs";
import OdriteHabilidadeInimigoData from "./data/item-habilidade-inimigo.mjs";
import OdriteCondicaoData from "./data/item-condicao.mjs";
import OdriteCharacterSheet from "./sheets/actor-sheet.mjs";
import OdriteInimigoSheet from "./sheets/inimigo-sheet.mjs";
import OdriteItemSheet from "./sheets/item-sheet.mjs";
import OdriteCharacterWizard from "./apps/character-wizard.mjs";
import { emboscarSelecao } from "./helpers/emboscada.mjs";
import { exportarFichaPDF, montarDocumentoImpressao } from "./apps/ficha-pdf.mjs";
import "./apps/combat-tracker.mjs";
import "./apps/quick-actions.mjs";
import "./apps/barra-acoes.mjs";
import "./apps/combate.mjs";
import "./apps/reacao.mjs";
import "./apps/conjuracao.mjs";
import "./apps/condicoes.mjs";
import "./apps/municao.mjs";
import "./apps/migracao-conteudo.mjs";
import "./apps/status.mjs";

Hooks.once("init", () => {
  console.log("Lendas de Odrite | Inicializando sistema");

  // emboscarSelecao fica exposta para o mestre chamar por macro: os tokens
  // selecionados emboscam os tokens marcados como alvo.
  game.odrite = { ODRITE, emboscarSelecao, exportarFichaPDF, montarDocumentoImpressao };
  CONFIG.ODRITE = ODRITE;

  // Regra em teste na mesa: repetir a mesma Manobra na rodada custava 1 Ponto
  // de Fadiga a partir do segundo uso. Vira ajuste em vez de código removido
  // para a decisão poder ser revertida sem nova versão do sistema.
  // Soma fixa ao dano de toda arma, aplicada no golpe. O +2 que estava em
  // teste aqui passou a ser gravado na própria arma (migração 9), então o
  // padrão é zero: deixar 2 somaria em cima do valor que já está na ficha.
  // Fica registrado para o próximo ajuste de equilíbrio ser um campo só.
  game.settings.register("odrite", "bonusDanoArmas", {
    name: "ODRITE.Ajuste.BonusDanoArmas.Nome",
    hint: "ODRITE.Ajuste.BonusDanoArmas.Dica",
    scope: "world",
    config: true,
    type: Number,
    default: 0
  });

  game.settings.register("odrite", "fadigaPorRepeticao", {
    name: "ODRITE.Ajuste.FadigaRepeticao.Nome",
    hint: "ODRITE.Ajuste.FadigaRepeticao.Dica",
    scope: "world",
    config: true,
    type: Boolean,
    default: false
  });


  CONFIG.Actor.documentClass = OdriteActor;
  CONFIG.Combat.documentClass = OdriteCombat;

  // Troca os 34 estados padrão do Foundry pelos do sistema. "morto" também
  // passa a marcar o combatente como derrotado no rastreador.
  CONFIG.statusEffects = ODRITE.statusEffects;
  CONFIG.specialStatusEffects.DEFEATED = "morto";

  CONFIG.Combat.initiative = {
    formula: "@atributos.agilidade.value",
    decimals: 0
  };

  CONFIG.Actor.dataModels = {
    character: OdriteCharacterData,
    inimigo: OdriteInimigoData
  };

  CONFIG.Item.dataModels = {
    arma: OdriteArmaData,
    armadura: OdriteArmaduraData,
    escudo: OdriteEscudoData,
    magia: OdriteMagiaData,
    habilidade: OdriteHabilidadeData,
    item: OdriteItemData,
    manobra: OdriteManobraData,
    habilidadeInimigo: OdriteHabilidadeInimigoData,
    condicao: OdriteCondicaoData
  };

  Actors.registerSheet("odrite", OdriteCharacterSheet, {
    types: ["character"],
    makeDefault: true,
    label: "ODRITE.SheetPersonagem"
  });

  Actors.registerSheet("odrite", OdriteInimigoSheet, {
    types: ["inimigo"],
    makeDefault: true,
    label: "ODRITE.SheetInimigo"
  });

  Items.registerSheet("odrite", OdriteItemSheet, {
    types: ["arma", "armadura", "escudo", "magia", "habilidade", "item", "manobra", "habilidadeInimigo", "condicao"],
    makeDefault: true,
    label: "ODRITE.SheetItem"
  });

  Handlebars.registerHelper("concat", (...args) => {
    args.pop();
    return args.join("");
  });

  Handlebars.registerHelper("eq", (a, b) => a === b);

  Handlebars.registerHelper("capitalize", (str) =>
    typeof str === "string" && str.length ? str[0].toUpperCase() + str.slice(1) : str
  );

  Handlebars.registerHelper("includes", (lista, valor) => Array.isArray(lista) && lista.includes(valor));

  Handlebars.registerHelper("lt", (a, b) => a < b);

  Handlebars.registerHelper("multiply", (a, b) => (Number(a) || 0) * (Number(b) || 0));

  Handlebars.registerHelper("or", (...args) => args.slice(0, -1).some(Boolean));

  Handlebars.registerHelper("not", (a) => !a);
});

Hooks.on("createActor", async (actor, options, userId) => {
  if (actor.type !== "character" || game.user.id !== userId) return;

  const s = actor.system;
  const ehFichaEmBranco =
    s.detalhes.raca === ODRITE.racas[0] &&
    s.detalhes.classe === ODRITE.classes[0] &&
    Object.values(s.atributos).every((a) => a.value === 10) &&
    actor.items.size === 0;
  if (!ehFichaEmBranco) return;

  const escolha = await foundry.applications.api.DialogV2.wait({
    window: { title: game.i18n.localize("ODRITE.Assistente.Titulo") },
    content: `<p>${game.i18n.localize("ODRITE.Assistente.Pergunta")}</p>`,
    buttons: [
      { action: "manual", label: game.i18n.localize("ODRITE.Assistente.Manual") },
      { action: "guiada", label: game.i18n.localize("ODRITE.Assistente.Guiada"), default: true }
    ],
    modal: true
  });

  if (escolha === "guiada") {
    actor.sheet?.close();
    new OdriteCharacterWizard(actor).render(true);
  }
});
