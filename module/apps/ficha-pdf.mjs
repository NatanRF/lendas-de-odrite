import { ODRITE } from "../config.mjs";
import { MACULA_MAXIMA } from "../helpers/macula.mjs";

/**
 * Exportação de fichas em PDF.
 *
 * Não há geração de PDF de verdade aqui, e é de propósito: embutir uma
 * biblioteca como a jsPDF custaria algumas centenas de KB no pacote do sistema
 * e ainda assim produziria um layout pior que o motor de impressão do próprio
 * navegador. O caminho é montar um documento A4 limpo numa janela separada e
 * deixar o usuário escolher "Salvar como PDF" no diálogo de impressão — que é
 * exatamente o que um PDF impresso seria, com texto selecionável e sem
 * dependência nenhuma.
 *
 * O documento é independente do Foundry: só o HTML renderizado mais a folha
 * `styles/odrite-impressao.css`, injetada inline para a janela não depender de
 * carregamento externo na hora de imprimir.
 */

const TEMPLATE_PERSONAGEM = "systems/odrite/templates/actor/ficha-impressao.hbs";
const TEMPLATE_INIMIGO = "systems/odrite/templates/actor/inimigo-impressao.hbs";
const FOLHA_IMPRESSAO = "systems/odrite/styles/odrite-impressao.css";

const TRACO = "—";

// `tipoDefesa` guarda a chave da Manobra Defensiva do livro; vazio significa
// defesa própria da criatura.
const DEFESA_ROTULOS = {
  esquivar: "ODRITE.Defesa.Esquivar",
  aparar: "ODRITE.Defesa.Aparar"
};

/** Devolve o valor, ou um travessão quando está vazio/zerado. */
function ou(valor, vazio = TRACO) {
  if (valor === null || valor === undefined) return vazio;
  const texto = String(valor).trim();
  return texto === "" || texto === "0" ? vazio : texto;
}

function campo(rotulo, valor) {
  return { rotulo: game.i18n.localize(rotulo), valor: ou(valor) };
}

function caixa(rotulo, valor, destaque = false) {
  return { rotulo: game.i18n.localize(rotulo), valor: String(valor), destaque };
}

function pips(total, marcados) {
  return Array.fromRange(total, 1).map((indice) => ({ cheio: indice <= marcados }));
}

function durabilidadeTexto(durabilidade) {
  if (!durabilidade?.max) return TRACO;
  return `${durabilidade.value}/${durabilidade.max}`;
}

/**
 * Enriquece o HTML de uma descrição (links de documento, rolagens inline).
 * Sem isso um `@UUID[...]` apareceria cru no papel.
 */
async function enriquecer(html, actor) {
  if (!html) return "";
  return foundry.applications.ux.TextEditor.implementation.enrichHTML(html, {
    secrets: false,
    rollData: actor.getRollData?.() ?? {},
    relativeTo: actor
  });
}

function listaAtributos(actor) {
  return Object.entries(ODRITE.atributos).map(([chave, rotulo]) => ({
    rotulo: game.i18n.localize(rotulo),
    valor: actor.system.atributos[chave].value
  }));
}

/* ------------------------------------------------------------------ contexto */

async function contextoPersonagem(actor) {
  const sys = actor.system;
  const itens = (tipo) => actor.items.filter((i) => i.type === tipo);

  const identidade = [
    campo("ODRITE.Raca", sys.detalhes.raca),
    campo("ODRITE.Classe", sys.detalhes.classe),
    campo("ODRITE.Tamanho", sys.detalhes.tamanho),
    campo("ODRITE.Experiencia", sys.detalhes.experiencia)
  ];
  if (sys.detalhes.devocao) {
    identidade.push(campo("ODRITE.Devocao.Titulo", sys.detalhes.devocao));
    identidade.push(campo("ODRITE.Impressao.BeneficioDevocao", sys.beneficioDevocao));
  }

  const estado = [
    caixa("ODRITE.Vitalidade", `${sys.vitalidade.value}/${sys.vitalidade.maxEfetivo}`, true),
    caixa("ODRITE.DadoTreinamento", `d${sys.dadoTreinamento}`, true),
    caixa("ODRITE.Manobras", sys.manobrasPorRodada),
    caixa("ODRITE.Deslocamento", `${sys.deslocamentoEfetivo} m`),
    caixa("ODRITE.PenalidadeArmadura", sys.penalidadeAgilidade || "0"),
    caixa("ODRITE.Carga", `${sys.cargaAtual}/${sys.capacidadeCarga}`)
  ];

  // Avisos que mudam como o personagem é jogado e precisam saltar da página.
  const alertas = [];
  if (sys.morto) alertas.push(game.i18n.localize("ODRITE.Morte.Tag"));
  else if (sys.inconsciente) alertas.push(game.i18n.localize("ODRITE.Morte.InconscienteTag"));
  if (sys.transformadoMaldicao) {
    alertas.push(game.i18n.localize("ODRITE.Conjuracao.TransformadoMaldicaoTag"));
  }
  if (sys.sobrecarregado) alertas.push(game.i18n.localize("ODRITE.Sobrecarregado"));

  const condicoes = itens("condicao").map((c) => {
    const valor = c.system.valor ? ` (${c.system.valor >= 0 ? "+" : ""}${c.system.valor})` : "";
    const duracao = c.system.permanente ? "" : ` · ${c.system.duracaoRodadas}r`;
    return { texto: `${c.name}${valor}${duracao}`, negativa: c.system.valor < 0 };
  });

  const sequelas = [
    ...(sys.ferimentosPermanentes ?? []),
    ...(sys.mutilacoes ?? []).map((chave) => game.i18n.localize(ODRITE.mutilacoes[chave] ?? chave))
  ];

  const armas = itens("arma").map((arma) => ({
    nome: arma.name,
    tipoAtaque: game.i18n.localize(ODRITE.tiposAtaque[arma.system.tipoAtaque] ?? ""),
    dano: ou(arma.system.dano),
    propriedade: ou(arma.system.propriedade),
    alcance: ou(arma.system.alcance),
    maos: ou(arma.system.maos),
    forcaMinima: ou(arma.system.forcaMinima),
    durabilidade: durabilidadeTexto(arma.system.durabilidade)
  }));

  const protecoes = [...itens("armadura"), ...itens("escudo")].map((item) => ({
    nome: item.name,
    tipo: ou(item.system.tipo),
    penalidade: ou(item.system.penalidade),
    forcaMinima: ou(item.system.forcaMinima),
    durabilidade: durabilidadeTexto(item.system.durabilidade)
  }));

  const prof = sys.proficiencias ?? {};
  const proficiencias = [
    campo("ODRITE.Proficiencias.Idiomas", prof.idiomas),
    campo("ODRITE.Proficiencias.Armas", prof.armas),
    campo("ODRITE.Proficiencias.Armaduras", prof.armaduras),
    campo("ODRITE.Proficiencias.Escudos", prof.escudos)
  ];

  const conjuracaoCampos = [];
  if (sys.fonteArcana) conjuracaoCampos.push(campo("ODRITE.FonteArcana", sys.fonteArcana));
  for (const [chave, rotulo] of [["um", "1"], ["dois", "2"], ["tres", "3"]]) {
    const caminho = sys.caminhosConjuracao?.[chave];
    if (caminho) conjuracaoCampos.push({ rotulo: `${game.i18n.localize("ODRITE.Magia.Caminho")} ${rotulo}`, valor: caminho });
  }

  const magias = [];
  for (const magia of itens("magia")) {
    magias.push({
      nome: magia.name,
      caminho: ou(magia.system.caminho),
      alcance: ou(magia.system.alcance),
      duracao: game.i18n.localize(ODRITE.duracoesMagia?.[magia.system.duracao] ?? "") || ou(magia.system.duracao),
      dano: ou(magia.system.dano),
      cura: ou(magia.system.cura),
      descricao: await enriquecer(magia.system.descricao, actor)
    });
  }

  const habilidades = [];
  for (const hab of itens("habilidade")) {
    const meta = [
      game.i18n.localize(ODRITE.tiposHabilidade[hab.system.tipo] ?? ""),
      hab.system.classe,
      hab.system.raca,
      hab.system.origem
    ].filter(Boolean).join(" · ");
    habilidades.push({
      nome: hab.name,
      meta,
      descricao: await enriquecer(hab.system.descricao, actor)
    });
  }

  const mochila = [];
  for (const item of itens("item").filter((i) => !i.system.slotEspecial)) {
    mochila.push({
      nome: item.name,
      quantidade: item.system.quantidade ?? 1,
      preco: ou(item.system.preco),
      descricao: await enriquecer(item.system.descricao, actor)
    });
  }

  // Aljava, cantil e algibeira ocupam espaço próprio na ficha de tela; no papel
  // viram tarjas, que é tudo que precisam ser.
  const slotsEspeciais = itens("item")
    .filter((i) => i.system.slotEspecial)
    .map((i) => {
      const cap = i.system.capacidade ? ` (${i.system.capacidade})` : "";
      return `${i.name}${cap}`;
    });

  const recursos = [caixa("ODRITE.Recursos.Drakeons", sys.recursos.drakeons, true)];
  for (const [tipo, rotulo] of Object.entries(ODRITE.tiposMunicao)) {
    recursos.push(caixa(rotulo, sys.recursos.municao[tipo] ?? 0));
  }
  recursos.push(caixa("ODRITE.Aljava", `${sys.recursos.municao.total}/${sys.recursos.municao.max}`));

  return {
    nome: actor.name,
    retrato: actor.img,
    subtitulo: [sys.detalhes.raca, sys.detalhes.classe].filter(Boolean).join(" · "),
    identidade,
    alertas,
    atributos: listaAtributos(actor),
    estado,
    fadigaPips: pips(sys.fadiga.limite, sys.fadiga.value),
    fadigaLegenda: game.i18n.format("ODRITE.Impressao.FadigaLegenda", {
      valor: sys.fadiga.value,
      limite: sys.fadiga.limite,
      penalidade: sys.fadiga.penalidade
    }),
    maculaPips: pips(MACULA_MAXIMA, sys.macula ?? 0),
    maculaLegenda: `${sys.macula ?? 0}/${MACULA_MAXIMA}`,
    condicoes,
    sequelas,
    armas,
    protecoes,
    proficiencias,
    conjuracaoCampos,
    magias,
    habilidades,
    mochila,
    slotsEspeciais,
    recursos,
    biografia: await enriquecer(sys.detalhes.biografia, actor),
    dataExportacao: new Date().toLocaleDateString("pt-BR")
  };
}

async function contextoInimigo(actor) {
  const sys = actor.system;
  const manobras = actor.items.filter((i) => i.type === "manobra");

  const ofensivas = [];
  for (const m of manobras.filter((i) => i.system.ofensiva)) {
    ofensivas.push({
      sorteio: m.system.sorteio || TRACO,
      nome: m.name,
      tipoAtaque: game.i18n.localize(ODRITE.tiposAtaque[m.system.tipoAtaque] ?? ""),
      dano: ou(m.system.dano),
      propriedade: ou(m.system.propriedade),
      custo: m.system.custo,
      durabilidade: durabilidadeTexto(m.system.durabilidade),
      descricao: await enriquecer(m.system.descricao, actor)
    });
  }
  ofensivas.sort((a, b) => (Number(a.sorteio) || 99) - (Number(b.sorteio) || 99));

  const defensivas = [];
  for (const m of manobras.filter((i) => i.system.defensiva)) {
    defensivas.push({
      nome: m.name,
      tipoDefesa: m.system.tipoDefesa
        ? game.i18n.localize(DEFESA_ROTULOS[m.system.tipoDefesa])
        : game.i18n.localize("ODRITE.ManobraDefesa.Propria"),
      custo: m.system.custo,
      durabilidade: durabilidadeTexto(m.system.durabilidade),
      descricao: await enriquecer(m.system.descricao, actor)
    });
  }

  const habilidades = [];
  for (const hab of actor.items.filter((i) => i.type === "habilidadeInimigo")) {
    habilidades.push({ nome: hab.name, descricao: await enriquecer(hab.system.descricao, actor) });
  }

  // O maior número cadastrado define o dado, igual à tabela de sorteio usada
  // em combate.
  const maiorSorteio = Math.max(0, ...manobras.map((m) => m.system.sorteio ?? 0));
  const sorteio = maiorSorteio
    ? game.i18n.format("ODRITE.Impressao.SorteioAviso", { dado: `d${maiorSorteio}` })
    : "";

  return {
    nome: actor.name,
    retrato: actor.img,
    subtitulo: actor.getFlag("odrite", "categoria") ?? "",
    identidade: [
      campo("ODRITE.Vitalidade", `${sys.vitalidade.value}/${sys.vitalidade.max}`),
      campo("ODRITE.Deslocamento", `${sys.deslocamento} m`),
      campo("ODRITE.Manobras", sys.manobrasPorRodada),
      campo("ODRITE.DadoTreinamento", `d${sys.dadoTreinamento}`)
    ],
    atributos: listaAtributos(actor),
    ofensivas,
    defensivas,
    habilidades,
    sorteio,
    dataExportacao: new Date().toLocaleDateString("pt-BR")
  };
}

/* ------------------------------------------------------------------ janela */

/** Espera as imagens da janela carregarem, para nenhuma sair em branco. */
function aguardarImagens(doc, limiteMs = 5000) {
  const pendentes = Array.from(doc.images).filter((img) => !img.complete);
  if (!pendentes.length) return Promise.resolve();

  return Promise.race([
    Promise.all(pendentes.map((img) => new Promise((resolve) => {
      img.addEventListener("load", resolve, { once: true });
      img.addEventListener("error", resolve, { once: true });
    }))),
    new Promise((resolve) => setTimeout(resolve, limiteMs))
  ]);
}

/**
 * Monta o documento HTML completo da ficha, pronto para ser escrito numa
 * janela. Separado da exportação para poder ser inspecionado (ou gravado em
 * arquivo por uma macro) sem abrir o diálogo de impressão.
 *
 * @param {Actor} actor  Personagem ou inimigo.
 * @returns {Promise<string|null>}  O documento, ou null se o tipo não serve.
 */
export async function montarDocumentoImpressao(actor) {
  if (!actor) return null;

  const personagem = actor.type === "character";
  if (!personagem && actor.type !== "inimigo") return null;

  const contexto = personagem ? await contextoPersonagem(actor) : await contextoInimigo(actor);
  const template = personagem ? TEMPLATE_PERSONAGEM : TEMPLATE_INIMIGO;

  const [corpo, folha] = await Promise.all([
    foundry.applications.handlebars.renderTemplate(template, contexto),
    fetch(foundry.utils.getRoute(FOLHA_IMPRESSAO)).then((r) => r.text())
  ]);

  // A barra `so-tela` existe porque o diálogo de impressão pode ser cancelado;
  // sem ela o usuário ficaria com uma janela sem saída óbvia de volta.
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<title>${Handlebars.escapeExpression(actor.name)}</title>
<style>${folha}</style>
</head>
<body>
<div class="so-tela">
  <span>${game.i18n.localize("ODRITE.Impressao.DicaSalvar")}</span>
  <button type="button" id="odrite-imprimir" onclick="window.print()">${game.i18n.localize("ODRITE.Impressao.Botao")}</button>
</div>
${corpo}
</body>
</html>`;
}

/**
 * Caminho alternativo quando o navegador barra a janela: um iframe oculto no
 * próprio documento do Foundry. Não depende de permissão de pop-up, mas também
 * não deixa o usuário folhear a ficha antes — vai direto para o diálogo, que
 * já tem a própria pré-visualização.
 *
 * O iframe é removido quando o diálogo fecha. `afterprint` não dispara em todo
 * navegador, então há um descarte por tempo como rede de segurança.
 */
async function imprimirPorIframe(documento, imprimir) {
  const iframe = document.createElement("iframe");
  iframe.setAttribute("aria-hidden", "true");
  iframe.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
  document.body.appendChild(iframe);

  iframe.contentDocument.open();
  iframe.contentDocument.write(documento);
  iframe.contentDocument.close();

  await aguardarImagens(iframe.contentDocument);

  const descartar = () => iframe.remove();
  iframe.contentWindow.addEventListener("afterprint", descartar, { once: true });
  setTimeout(descartar, 120000);

  if (imprimir) {
    iframe.contentWindow.focus();
    iframe.contentWindow.print();
  }
  return iframe;
}

/**
 * Monta a ficha e abre o diálogo de impressão, de onde o usuário escolhe
 * "Salvar como PDF".
 *
 * @param {Actor} actor  Personagem ou inimigo.
 * @param {object} [opcoes]
 * @param {boolean} [opcoes.imprimir=true]  Abrir o diálogo automaticamente.
 * @returns {Promise<Window|HTMLIFrameElement|null>}  O meio usado, ou null.
 */
export async function exportarFichaPDF(actor, { imprimir = true } = {}) {
  const documento = await montarDocumentoImpressao(actor);
  if (!documento) {
    ui.notifications.warn(game.i18n.localize("ODRITE.Impressao.TipoNaoSuportado"));
    return null;
  }

  // A janela só abre se a chamada veio de um gesto do usuário. Quando não
  // abre, o iframe resolve sem incomodar ninguém com configuração de pop-up.
  const janela = window.open("", "_blank", "width=900,height=1000,menubar=no,toolbar=no");
  if (!janela) return imprimirPorIframe(documento, imprimir);

  janela.document.write(documento);
  janela.document.close();

  await aguardarImagens(janela.document);
  janela.focus();
  if (imprimir) janela.print();

  return janela;
}
