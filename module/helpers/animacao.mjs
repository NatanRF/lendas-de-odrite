import { ODRITE } from "../config.mjs";

/**
 * Animações visuais das conjurações, via módulo Sequencer + biblioteca JB2A.
 *
 * Os dois são dependência OPCIONAL: sem eles o sistema funciona igual, só sem
 * imagem. Nenhuma regra depende daqui, então qualquer erro de animação é
 * registrado e engolido — perder um vídeo não pode abortar uma conjuração que
 * já mexeu em Vitalidade.
 */

/** Se há motor de animação disponível nesta sessão. */
export function animacaoDisponivel() {
  return !!game.modules.get("sequencer")?.active && typeof Sequence === "function";
}

/**
 * Qual preset tocar, considerando a inversão do Eco 6.
 *
 * Sem isso uma Lança de Fogo invertida em cura sairia com animação de fogo
 * enquanto devolve Vitalidade, que é justamente o que confunde na mesa.
 */
function presetEfetivo(item, inverterEfeito) {
  const chave = item.system.animacao;
  if (!inverterEfeito) return ODRITE.animacoesConjuracao[chave];

  const curava = !!String(item.system.cura ?? "").trim() && item.system.cura !== "0";
  return ODRITE.animacoesConjuracao[curava ? "maldicao" : "cura"];
}

/** Primeiro token do ator na cena ativa, ou null se ele não estiver em cena. */
function tokenDe(actor) {
  return actor?.getActiveTokens?.(false, false)?.[0] ?? null;
}

/**
 * Toca a sequência de um preset já resolvido.
 * @param {{arquivo: string, tipo: string}} preset
 * @param {Token} origem
 * @param {Token} destino
 */
async function tocar(preset, origem, destino) {
  if (!Sequencer.Database.entryExists(preset.arquivo)) {
    console.warn(`Lendas de Odrite | Animação ausente no JB2A: ${preset.arquivo}`);
    return;
  }

  try {
    const sequencia = new Sequence();
    const efeito = sequencia.effect().file(preset.arquivo);

    // Projétil e golpe corpo a corpo esticam da origem ao alvo; os demais
    // tocam sobre um token só.
    if (preset.tipo === "projetil" || preset.tipo === "corpoACorpo") {
      efeito.atLocation(origem).stretchTo(destino);
    } else {
      efeito.atLocation(preset.tipo === "conjurador" ? origem : destino).scaleToObject(1.6);
    }

    await sequencia.play();
  } catch (erro) {
    console.error("Lendas de Odrite | Falha ao tocar animação", erro);
  }
}

/**
 * Anima um acerto com arma. O preset vem da categoria, então nenhuma arma
 * precisa ser configurada — inclusive as que o mestre criar depois.
 * @param {Actor} atacante
 * @param {Item} item Arma usada.
 * @param {Actor} [alvo]
 */
export async function animarAtaque(atacante, item, alvo) {
  if (!animacaoDisponivel() || item?.type !== "arma") return;

  const base = ODRITE.animacoesArma[item.system.categoria];
  if (!base) return;

  const duasMaos = item.system.maos === "2 mãos";
  const preset = { ...base, arquivo: (duasMaos && base.duasMaos) || base.arquivo };

  const origem = tokenDe(atacante);
  if (!origem) return;
  return tocar(preset, origem, tokenDe(alvo) ?? origem);
}

/**
 * Toca a animação de uma conjuração bem-sucedida.
 *
 * Chamada depois dos Ecos serem resolvidos, para a animação refletir o que
 * realmente aconteceu.
 * @param {Actor} actor Conjurador.
 * @param {Item} item
 * @param {Actor} [alvo]
 * @param {object} [opcoes]
 * @param {boolean} [opcoes.inverterEfeito]
 */
export async function animarConjuracao(actor, item, alvo, { inverterEfeito = false } = {}) {
  if (!animacaoDisponivel()) return;

  const preset = presetEfetivo(item, inverterEfeito);
  if (!preset) return;

  const origem = tokenDe(actor);
  if (!origem) return;
  return tocar(preset, origem, tokenDe(alvo) ?? origem);
}
