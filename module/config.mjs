export const ODRITE = {};

ODRITE.atributos = {
  forca: "ODRITE.Atributo.Forca",
  agilidade: "ODRITE.Atributo.Agilidade",
  resistencia: "ODRITE.Atributo.Resistencia",
  influencia: "ODRITE.Atributo.Influencia",
  mente: "ODRITE.Atributo.Mente",
  sentidos: "ODRITE.Atributo.Sentidos",
  conjuracao: "ODRITE.Atributo.Conjuracao"
};

/**
 * Tamanho do dado de treinamento de armas por nível (1 a 5).
 * Nível 1 = d12 (mais difícil), nível 5 = d4 (mais fácil de tirar 1).
 */
ODRITE.dadoTreinamentoPorNivel = {
  1: 12,
  2: 10,
  3: 8,
  4: 6,
  5: 4
};

ODRITE.dadoRefinamentoMagia = 6;

ODRITE.duracoesMagia = {
  instantaneo: "ODRITE.Magia.DuracaoInstantaneo",
  rodada: "ODRITE.Magia.DuracaoRodada",
  manutencao: "ODRITE.Magia.DuracaoManutencao"
};

ODRITE.tiposAtaque = {
  corpoACorpo: "ODRITE.TipoAtaque.CorpoACorpo",
  distancia: "ODRITE.TipoAtaque.Distancia"
};

// Como o valor de Dano da conjuração é usado. Nem toda conjuração com um
// número o aplica direto no alvo: algumas somam aos ataques do conjurador,
// outras respondem a um ataque recebido. A Duração continua definindo por
// quanto tempo o efeito dura.
ODRITE.efeitosConjuracao = {
  direto: "ODRITE.Conjuracao.Efeito.Direto",
  resistido: "ODRITE.Conjuracao.Efeito.Resistido",
  bonusDano: "ODRITE.Conjuracao.Efeito.BonusDano",
  auraTurno: "ODRITE.Conjuracao.Efeito.AuraTurno",
  represalia: "ODRITE.Conjuracao.Efeito.Represalia"
};

// Projéteis. O Arco dispara Flechas; as Bestas, Dardos. Cada tipo tem seu
// próprio estoque, mas todos dividem a capacidade da aljava.
ODRITE.tiposMunicao = {
  flecha: "ODRITE.Municao.Flecha",
  dardo: "ODRITE.Municao.Dardo"
};

// Manobras que uma habilidade pode conceder "sem contabilizar em suas
// Manobras de Combate". "qualquer" cobre qualquer manobra.
ODRITE.acoesLivres = {
  qualquer: "ODRITE.AcaoLivre.qualquer",
  atacar: "ODRITE.AcaoLivre.atacar",
  conjurar: "ODRITE.AcaoLivre.conjurar",
  esquivar: "ODRITE.AcaoLivre.esquivar",
  aparar: "ODRITE.AcaoLivre.aparar",
  bloquear: "ODRITE.AcaoLivre.bloquear",
  mitigar: "ODRITE.AcaoLivre.mitigar",
  recarregar: "ODRITE.AcaoLivre.recarregar",
  sacar: "ODRITE.AcaoLivre.sacar",
  consumir: "ODRITE.AcaoLivre.consumir",
  movimentar: "ODRITE.AcaoLivre.movimentar",
  desvencilhar: "ODRITE.AcaoLivre.desvencilhar",
  resguardar: "ODRITE.AcaoLivre.resguardar",
  golpeOportuno: "ODRITE.AcaoLivre.golpeOportuno"
};

// Manobras que só acontecem porque alguém as declara: nenhum teste ou item as
// dispara, então a barra de ações oferece um botão para cada uma. A chave é a
// mesma de acoesLivres; "qualquer" é o gasto avulso, sem regra própria.
ODRITE.manobrasDeclaradas = {
  movimentar: "fa-person-running",
  desvencilhar: "fa-person-walking-arrow-right",
  resguardar: "fa-user-shield",
  golpeOportuno: "fa-hand-fist",
  qualquer: "fa-ellipsis"
};

// Condições do livro que têm efeito mecânico próprio, além do modificador
// numérico comum a qualquer Condição.
/**
 * Animações de conjuração, tocadas pelo Sequencer quando ele estiver ativo.
 *
 * Os caminhos apontam para a biblioteca gratuita do JB2A e são guardados aqui,
 * não nos itens: trocar pela versão do Patreon, ou consertar um caminho que
 * mudou de nome numa atualização, é editar só este mapa.
 *
 * `tipo` decide a chamada do Sequencer, e vem da natureza do arquivo:
 *  - projetil: o vídeo estica da origem ao alvo (arquivos com sufixo de alcance)
 *  - alvo / conjurador: o vídeo toca sobre um token
 */
ODRITE.animacoesConjuracao = {
  fogo:      { rotulo: "ODRITE.Animacao.Fogo",      arquivo: "jb2a.fire_bolt.orange",                 tipo: "projetil" },
  gelo:      { rotulo: "ODRITE.Animacao.Gelo",      arquivo: "jb2a.ray_of_frost.blue",                tipo: "projetil" },
  // A rajada é uma faixa 1200x200, feita para ser esticada do conjurador ao
  // alvo; o redemoinho é 400x400 e fica sobre o token.
  vento:     { rotulo: "ODRITE.Animacao.Vento",     arquivo: "jb2a.gust_of_wind.veryfast",            tipo: "projetil" },
  redemoinho:{ rotulo: "ODRITE.Animacao.Redemoinho", arquivo: "jb2a.whirlwind.bluegrey",              tipo: "alvo" },
  agua:      { rotulo: "ODRITE.Animacao.Agua",      arquivo: "jb2a.liquid.splash",                    tipo: "alvo" },
  raio:      { rotulo: "ODRITE.Animacao.Raio",      arquivo: "jb2a.chain_lightning.primary.blue",     tipo: "projetil" },
  sagrado:   { rotulo: "ODRITE.Animacao.Sagrado",   arquivo: "jb2a.guiding_bolt.01",                  tipo: "projetil" },
  maldicao:  { rotulo: "ODRITE.Animacao.Maldicao",  arquivo: "jb2a.eldritch_blast.purple",            tipo: "projetil" },
  cura:      { rotulo: "ODRITE.Animacao.Cura",      arquivo: "jb2a.healing_generic.400px.blue",       tipo: "alvo" },
  natureza:  { rotulo: "ODRITE.Animacao.Natureza",  arquivo: "jb2a.swirling_leaves.complete.01.green", tipo: "alvo" },
  mente:     { rotulo: "ODRITE.Animacao.Mente",     arquivo: "jb2a.dizzy_stars.400px.blueorange",     tipo: "alvo" },
  barreira:  { rotulo: "ODRITE.Animacao.Barreira",  arquivo: "jb2a.shield.01.complete.01.blue",       tipo: "alvo" },
  escuridao: { rotulo: "ODRITE.Animacao.Escuridao", arquivo: "jb2a.darkness.black",                   tipo: "alvo" },
  conjurar:  { rotulo: "ODRITE.Animacao.Conjurar",  arquivo: "jb2a.cast_generic.01.yellow",           tipo: "conjurador" }
};

/**
 * Animações de ataque com arma, derivadas da categoria — nenhuma arma precisa
 * de campo novo, e uma arma caseira já nasce animada se tiver categoria.
 *
 * `duasMaos` troca o vídeo quando a empunhadura é maior: uma Espada Longa
 * merece o golpe de montante, não o de espada curta.
 */
ODRITE.animacoesArma = {
  Adagas:   { arquivo: "jb2a.dagger.melee.02",        tipo: "corpoACorpo" },
  Espadas:  { arquivo: "jb2a.sword.melee.01",         tipo: "corpoACorpo", duasMaos: "jb2a.greatsword.melee.standard" },
  Machados: { arquivo: "jb2a.handaxe.melee.standard", tipo: "corpoACorpo", duasMaos: "jb2a.greataxe.melee.standard" },
  Lanças:   { arquivo: "jb2a.spear.melee.01",         tipo: "corpoACorpo" },
  // Maça Pesada usa o porrete e o Martelo de Batalha o malho: antes os dois
  // caíam no mesmo `maul` e ficavam idênticos em cena.
  Maças:    { arquivo: "jb2a.mace.melee.01",          tipo: "corpoACorpo", duasMaos: "jb2a.greatclub.standard" },
  Martelos: { arquivo: "jb2a.warhammer.melee.01",     tipo: "corpoACorpo", duasMaos: "jb2a.maul.melee.standard" },
  // Foice é golpe curvo, não investida de haste — o `glaive` era quase igual
  // ao da Lança porque ambos são ataques de haste em branco.
  Foices:   { arquivo: "jb2a.scimitar.melee.01",      tipo: "corpoACorpo", duasMaos: "jb2a.falchion.melee.01" },
  Bastões:  { arquivo: "jb2a.quarterstaff.melee.01",  tipo: "corpoACorpo" },
  Arcos:    { arquivo: "jb2a.arrow.physical.white",   tipo: "projetil" },
  Bestas:   { arquivo: "jb2a.arrow.physical.blue",    tipo: "projetil" }
};

// Itens que se gastam ao serem usados, com efeito automático. A manobra
// "Usar Consumíveis" nunca cobra Fadiga por repetição.
ODRITE.consumiveis = {
  elixirVitalidade: "ODRITE.Consumivel.ElixirVitalidade",
  elixirVigor: "ODRITE.Consumivel.ElixirVigor",
  antidoto: "ODRITE.Consumivel.Antidoto"
};

ODRITE.condicoesNomeadas = {
  sangrando: "ODRITE.Condicao.Nomeada.Sangrando",
  caido: "ODRITE.Condicao.Nomeada.Caido",
  envenenado: "ODRITE.Condicao.Nomeada.Envenenado",
  imobilizado: "ODRITE.Condicao.Nomeada.Imobilizado"
};

// Sequelas permanentes gravadas em `system.mutilacoes`. Ficam aqui, e não na
// ficha, porque tanto a ficha de tela quanto a de impressão precisam do rótulo.
ODRITE.mutilacoes = {
  traumaColuna: "ODRITE.Mutilacao.TraumaColuna",
  maoDecepada: "ODRITE.Mutilacao.MaoDecepada",
  bracoDecepado: "ODRITE.Mutilacao.BracoDecepado",
  peDecepado: "ODRITE.Mutilacao.PeDecepado"
};

/**
 * Substitui a lista de estados do HUD de token pela do sistema.
 *
 * Estes ícones são só uma vitrine: a condição de verdade é o Item embutido do
 * tipo `condicao` (ou `system.morto`). `apps/status.mjs` mantém os dois lados
 * em sincronia — sem isso o token mostraria uma coisa e as rolagens outra.
 *
 * "morto" e "inconsciente" entram para aparecer no token, mas não são
 * alternáveis pelo HUD: morte se resolve pelas regras e pelo botão Reviver.
 */
ODRITE.statusEffects = [
  { id: "sangrando", name: "ODRITE.Condicao.Nomeada.Sangrando", img: "icons/svg/blood.svg" },
  { id: "caido", name: "ODRITE.Condicao.Nomeada.Caido", img: "icons/svg/falling.svg" },
  { id: "envenenado", name: "ODRITE.Condicao.Nomeada.Envenenado", img: "icons/svg/poison.svg" },
  { id: "imobilizado", name: "ODRITE.Condicao.Nomeada.Imobilizado", img: "icons/svg/net.svg" },
  { id: "inconsciente", name: "ODRITE.Morte.InconscienteTag", img: "icons/svg/unconscious.svg" },
  { id: "morto", name: "ODRITE.Morte.Tag", img: "icons/svg/skull.svg" }
];

// Estados derivados do sistema: aparecem no token, mas não se alternam pelo HUD.
ODRITE.statusSomenteExibicao = ["morto", "inconsciente"];

/**
 * Escala de dificuldade situacional, aplicada ao Valor Alvo antes da rolagem.
 *
 * Os degraus já apareciam espalhados pelas regras — Caído deixa o ataque Muito
 * Fácil, Debilitar deixa a próxima rolagem Muito Difícil — mas não existiam
 * como escolha do jogador na hora de rolar. A ordem aqui é a de exibição, do
 * mais favorável ao mais severo.
 */
ODRITE.dificuldades = {
  muitoFacil: { rotulo: "ODRITE.Dificuldade.MuitoFacil", valor: 4 },
  facil: { rotulo: "ODRITE.Dificuldade.Facil", valor: 2 },
  normal: { rotulo: "ODRITE.Dificuldade.Normal", valor: 0 },
  dificil: { rotulo: "ODRITE.Dificuldade.Dificil", valor: -2 },
  muitoDificil: { rotulo: "ODRITE.Dificuldade.MuitoDificil", valor: -4 }
};

ODRITE.atributoPorTipoAtaque = {
  corpoACorpo: "forca",
  distancia: "agilidade"
};

ODRITE.tiposHabilidade = {
  passiva: "ODRITE.TipoHabilidade.Passiva",
  ativa: "ODRITE.TipoHabilidade.Ativa",
  conjuracao: "ODRITE.TipoHabilidade.Conjuracao"
};

ODRITE.racas = ["Humano", "Nitz", "Rhundrak", "Draenir", "Alster"];

/**
 * Povos que mudaram de nome, do valor antigo para o novo.
 *
 * O nome do povo é o próprio valor gravado na ficha e os campos que o guardam
 * são restritos por `choices`. Um documento com o nome antigo é rejeitado na
 * validação e nem chega a entrar no mundo — por isso a troca precisa acontecer
 * em `migrateData`, durante a limpeza do dado, e não num hook de `ready`, que
 * só roda depois de o documento já ter sido recusado.
 */
ODRITE.racasRenomeadas = { Elster: "Alster" };

/** Aplica a renomeação de povo a um valor cru, se houver. */
export function migrarNomeDeRaca(source, caminho) {
  const partes = caminho.split(".");
  const chave = partes.pop();
  const alvo = partes.reduce((o, p) => o?.[p], source);
  const novo = ODRITE.racasRenomeadas[alvo?.[chave]];
  if (novo) alvo[chave] = novo;
}

ODRITE.classes = ["Guerreiro", "Caçador", "Assassino", "Canalizador", "Combatente Sagrado"];

ODRITE.empunhaduras = ["1 mão", "2 mãos", "1 ou 2 mãos"];

ODRITE.categoriasHabilidade = {
  basica: "ODRITE.CategoriaHabilidade.Basica",
  lista: "ODRITE.CategoriaHabilidade.Lista"
};

ODRITE.fontesArcanas = ["Bênção Divina", "Pacto Amaldiçoado"];

ODRITE.caminhosConjuracao = ["Caminho da Vida", "Caminho da Guerra", "Caminho Elemental", "Caminho da Natureza", "Caminho da Mente"];

ODRITE.categoriasArma = ["Adagas", "Espadas", "Machados", "Lanças", "Maças", "Martelos", "Foices", "Bastões", "Arcos", "Bestas"];

/**
 * Dados mecânicos por raça, usados pelo assistente de criação de personagem.
 * bonusAtributo: "qualquer" ou lista de chaves de atributo permitidas para o bônus +1.
 */
ODRITE.dadosRacas = {
  Humano: {
    tamanho: "Padrão",
    vitalidade: 5,
    deslocamento: 10,
    bonusAtributo: "qualquer",
    idiomaRacial: null,
    idiomaLimiarMente: 10,
    nivelTreinamentoInicial: 2,
    listaExtra: 1
  },
  Nitz: {
    tamanho: "Pequeno",
    vitalidade: 3,
    deslocamento: 12,
    bonusAtributo: ["agilidade", "conjuracao"],
    idiomaRacial: "Nitz",
    idiomaLimiarMente: 8
  },
  Rhundrak: {
    tamanho: "Padrão",
    vitalidade: 6,
    deslocamento: 14,
    bonusAtributo: ["sentidos", "agilidade"],
    idiomaRacial: "Rhundrak",
    idiomaLimiarMente: 12
  },
  Draenir: {
    tamanho: "Padrão",
    vitalidade: 7,
    deslocamento: 10,
    bonusAtributo: ["resistencia", "influencia"],
    idiomaRacial: "Draenir",
    idiomaLimiarMente: 9
  },
  Alster: {
    tamanho: "Padrão",
    vitalidade: 4,
    deslocamento: 12,
    bonusAtributo: ["agilidade", "mente"],
    idiomaRacial: "Alster",
    idiomaLimiarMente: 11
  }
};

/**
 * Dados mecânicos por classe, usados pelo assistente de criação de personagem.
 * armaduras: "todas" ou lista de tiers (Leve/Média/Pesada).
 * escudos: "todos" ou lista de tiers (Pequeno/Médio/Grande).
 */
ODRITE.dadosClasses = {
  Guerreiro: { conjuradora: false, vitalidade: 6, categoriasArma: 3, armaduras: "todas", escudos: "todos", atributoPrincipal: ["forca", "resistencia"] },
  "Caçador": { conjuradora: false, vitalidade: 5, categoriasArma: 3, armaduras: ["Leve", "Média"], escudos: [], atributoPrincipal: ["agilidade", "sentidos"] },
  Assassino: { conjuradora: false, vitalidade: 4, categoriasArma: 3, armaduras: ["Leve"], escudos: ["Pequeno"], atributoPrincipal: ["agilidade", "influencia"] },
  Canalizador: { conjuradora: true, vitalidade: 3, categoriasArma: 1, armaduras: ["Leve"], escudos: ["Pequeno"], atributoPrincipal: ["conjuracao", "mente"] },
  "Combatente Sagrado": { conjuradora: true, vitalidade: 7, categoriasArma: 2, armaduras: "todas", escudos: "todos", fonteArcanaFixa: "Bênção Divina", atributoPrincipal: ["conjuracao", "resistencia"] }
};

/**
 * Devoção do Combatente Sagrado, que só conjura pela Bênção Divina. Cada deus
 * determina o(s) Caminho(s) de Conjuração disponíveis (`caminhos: null` deixa
 * o jogador escolher 1 livremente) e concede um benefício próprio.
 */
ODRITE.devocoes = {
  Vimera: { caminhos: ["Caminho da Vida"], beneficio: "curaAdicional" },
  Zerlios: { caminhos: ["Caminho da Guerra"], beneficio: "todasCategoriasArma" },
  Kaerys: { caminhos: null, beneficio: "bonusTesteConjuracao" }
};

/** Devoções agrupadas pelo benefício, para consulta rápida nas regras. */
ODRITE.devocaoPorBeneficio = Object.fromEntries(
  Object.entries(ODRITE.devocoes).map(([deus, dados]) => [dados.beneficio, deus])
);
