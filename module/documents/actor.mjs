import { ODRITE } from "../config.mjs";
import { rolarTesteRollUnder } from "../helpers/dice.mjs";
import {
  obterAlvo,
  processarAcerto,
  processarAcertoAbsoluto,
  processarAcertoFatal,
  processarFalhaAbsoluta,
  registrarUsoManobra,
  consumirManobraInimigo,
  concederIsencaoProximoAtaque,
  escolherBeneficioTreinamento,
  perguntarRefazerAtaque,
  motivoArmaIndisponivel,
  podeUsarManobra
} from "../helpers/combate.mjs";
import { resolverConjuracao, ativarManutencao } from "../helpers/conjuracao.mjs";
import {
  aplicarCondicao,
  aplicarCondicaoNomeada,
  acertoAutomaticoContra,
  condicaoNomeada,
  modificadoresContraAlvo,
  removerCondicaoNomeada
} from "../helpers/condicoes.mjs";
import { MACULA_MAXIMA, modificadoresMacula } from "../helpers/macula.mjs";
import { rolarValor } from "../helpers/formula.mjs";
import { aplicarBonusDeDano } from "../helpers/efeitos-magia.mjs";
import { animarAtaque } from "../helpers/animacao.mjs";
import { desistirDasOfertas, oferecerDepoisDoAtaque } from "../apps/depois-do-ataque.mjs";
import { usarHabilidadesDeAtaque } from "../apps/habilidades-reativas.mjs";

export default class OdriteActor extends Actor {
  /**
   * O token de um personagem é a própria ficha: dano, Mácula e ferimentos têm
   * de acompanhá-lo entre cenas. Inimigos seguem com uma cópia por token.
   * @override
   */
  async _preCreate(data, options, user) {
    const result = await super._preCreate(data, options, user);
    if (result === false) return false;

    // Ficha duplicada ou importada já traz a escolha de quem a fez.
    if (this.type === "character" && data.prototypeToken?.actorLink === undefined) {
      this.updateSource({ "prototypeToken.actorLink": true });
    }
  }

  /** @override */
  async _preUpdate(changes, options, user) {
    const result = await super._preUpdate(changes, options, user);
    if (result === false) return false;

    // Precisa vir antes de tudo: um campo numérico esvaziado chega aqui como
    // null e envenenaria as regras abaixo.
    if (this._descartarNumerosVazios(changes)) {
      // A escrita descartada pode deixar o update vazio, e aí o Foundry não
      // redesenha — o campo continuaria em branco na tela, divergindo do
      // valor guardado. O render devolve o número anterior ao campo.
      this.render(false);
    }

    const novaFadiga = changes.system?.fadiga?.value;
    const limite = this.system.fadiga?.limite ?? 12;
    if (novaFadiga >= limite) {
      foundry.utils.setProperty(changes, "system.vitalidade.value", 0);
    }

    if (this.type === "character") {
      await this._verificarMorteAtributo(changes);
      this._verificarConsumoPelaMacula(changes);
    }
  }

  /**
   * O quinto Ponto de Mácula consome o hospedeiro: o personagem perde o
   * controle e se transforma numa Maldição. Entra na mesma escrita que
   * registrou o ponto.
   *
   * O caminho de volta existe só para o mestre desfazer marcação errada: em
   * jogo a Mácula nunca desce. Sem ele, uma correção deixaria a ficha
   * transformada para sempre, já que nada mais limpa essa marca.
   * @param {object} changes
   */
  _verificarConsumoPelaMacula(changes) {
    const nova = changes.system?.macula;
    if (!Number.isFinite(nova)) return;

    if (nova < MACULA_MAXIMA) {
      if (this.system.transformadoMaldicao) {
        foundry.utils.setProperty(changes, "system.transformadoMaldicao", false);
      }
      return;
    }

    if (this.system.transformadoMaldicao) return;

    foundry.utils.setProperty(changes, "system.transformadoMaldicao", true);

    ChatMessage.create({
      content: `<p>${game.i18n.format("ODRITE.Macula.Consumido", { nome: this.name })}</p>`,
      speaker: ChatMessage.getSpeaker({ actor: this })
    });
  }

  /**
   * Descarta mudanças que esvaziariam um campo numérico.
   *
   * Os NumberField do sistema são nullable, e um `<input type="number">`
   * limpo na ficha envia string vazia, que o DataModel converte em null antes
   * de chegar aqui. Gravar esse null é pior do que ignorar a edição: um
   * atributo null faz `d20 <= null` ser sempre falso, então todo teste
   * daquele atributo passaria a falhar sem nenhum erro visível.
   *
   * Não dá para resolver com `nullable: false` — o campo vazio viraria 0, e
   * 0 num atributo mata o personagem pela regra geral. Aqui a edição
   * inválida simplesmente não acontece e o valor anterior permanece.
   *
   * @param {object} changes Dados da atualização, já limpos pelo DataModel.
   * @returns {boolean} Se alguma mudança foi descartada.
   */
  _descartarNumerosVazios(changes) {
    if (!changes.system) return false;
    let descartou = false;

    const limpar = (novos, atuais) => {
      for (const [chave, valor] of Object.entries(novos)) {
        const atual = atuais?.[chave];

        if (valor && typeof valor === "object" && !Array.isArray(valor)) {
          limpar(valor, atual);
          if (!Object.keys(valor).length) delete novos[chave];
        } else if (typeof atual === "number" && !Number.isFinite(valor)) {
          delete novos[chave];
          descartou = true;
        }
      }
    };

    limpar(changes.system, this.system);
    if (!Object.keys(changes.system).length) delete changes.system;
    return descartou;
  }

  /**
   * Qualquer atributo reduzido a 0, por qualquer meio, mata o personagem.
   * Roda dentro do _preUpdate para que a morte entre na mesma escrita que
   * zerou o atributo.
   * @param {object} changes
   */
  async _verificarMorteAtributo(changes) {
    const atributos = changes.system?.atributos;
    if (!atributos || this.system.morto) return;

    // Number.isFinite evita que um campo limpo na ficha (null/NaN, que o JS
    // compararia como 0) mate o personagem por acidente.
    const zerado = Object.entries(atributos).find(
      ([, dados]) => Number.isFinite(dados?.value) && dados.value <= 0
    );
    if (!zerado) return;

    foundry.utils.setProperty(changes, "system.morto", true);
    foundry.utils.setProperty(changes, "system.vitalidade.value", 0);

    ChatMessage.create({
      content: `<p>${game.i18n.format("ODRITE.Morte.AtributoZerado", {
        nome: this.name,
        atributo: game.i18n.localize(ODRITE.atributos[zerado[0]] ?? zerado[0])
      })}</p>`,
      speaker: ChatMessage.getSpeaker({ actor: this })
    });
  }

  /**
   * Modificadores base de d20 para um atributo: Fadiga e Mácula valem para
   * qualquer teste; a penalidade de armadura/escudo conta apenas em testes de
   * Agilidade, e ataques com arma a dispensam.
   * @param {string} chave
   * @param {object} [opcoes]
   * @param {boolean} [opcoes.incluirPenalidadeArmadura]
   * @returns {{label: string, valor: number}[]}
   */
  _modificadoresBase(chave, { incluirPenalidadeArmadura = true } = {}) {
    const modificadores = [];
    const fadiga = this.system.fadiga?.penalidade ?? 0;
    // Rótulo explícito: "Fadiga: -4" no card era lido como "recebeu 4 Pontos
    // de Fadiga", que é outra coisa e aparece na linha de baixo.
    if (fadiga) modificadores.push({ label: game.i18n.localize("ODRITE.PenalidadeFadiga"), valor: fadiga });

    modificadores.push(...modificadoresMacula(this, chave));

    if (incluirPenalidadeArmadura && chave === "agilidade") {
      const armadura = this.system.penalidadeAgilidade ?? 0;
      if (armadura) modificadores.push({ label: game.i18n.localize("ODRITE.PenalidadeArmadura"), valor: -armadura });
    }

    // Devoção a Kaerys: +1 no valor alvo de todo teste de Conjuração.
    if (chave === "conjuracao" && this.system.beneficioDevocao === "bonusTesteConjuracao") {
      modificadores.push({ label: game.i18n.localize("ODRITE.Devocao.BonusKaerys"), valor: 1 });
    }

    return modificadores;
  }

  /**
   * Clique num ícone do HUD de token.
   *
   * O Foundry mexeria direto num ActiveEffect, que este sistema não lê. O
   * clique é redirecionado para a condição de verdade — o Item embutido — e o
   * ícone aparece sozinho, pela sincronia em apps/status.mjs.
   * @override
   */
  async toggleStatusEffect(statusId, opcoes = {}) {
    // Morto e inconsciente saem do estado do personagem, não de um botão.
    if (ODRITE.statusSomenteExibicao.includes(statusId)) {
      ui.notifications.info(game.i18n.localize("ODRITE.Condicao.StatusDerivado"));
      return false;
    }

    // Um id fora da lista faz o Foundry lançar exceção, e isso abortaria a
    // resolução do ataque no meio — com o dano já aplicado. Avisar no console
    // e seguir é melhor que derrubar o combate por um ícone.
    if (!ODRITE.condicoesNomeadas[statusId]) {
      if (!CONFIG.statusEffects.some((s) => s.id === statusId)) {
        console.warn(`Lendas de Odrite | Estado desconhecido ignorado: ${statusId}`);
        return false;
      }
      return super.toggleStatusEffect(statusId, opcoes);
    }

    const ativa = !!condicaoNomeada(this, statusId);
    const ligar = opcoes.active ?? !ativa;
    if (ligar === ativa) return ativa;

    if (ligar) await aplicarCondicaoNomeada(this, statusId);
    else await removerCondicaoNomeada(this, statusId);
    return ligar;
  }

  /**
   * Maestria com Armas: bônus no valor alvo do teste de acerto quando a arma
   * pertence a uma das categorias dominadas.
   *
   * A lista mora na própria habilidade, não no ator: a maestria só existe
   * enquanto o personagem tiver a habilidade, e perder a habilidade tira o
   * bônus junto. Cada habilidade que conceda maestria entra como sua própria
   * linha no card, para o jogador ver de onde veio.
   * @param {Item} item Arma usada no ataque.
   * @returns {{label: string, valor: number}[]}
   */
  _modificadoresMaestria(item) {
    if (item?.type !== "arma") return [];
    const categoria = item.system.categoria;
    if (!categoria) return [];

    return this.items
      .filter((h) =>
        h.type === "habilidade" &&
        h.system.bonusAcertoValor &&
        h.system.bonusAcertoCategorias?.includes(categoria)
      )
      .map((h) => ({ label: h.name, valor: h.system.bonusAcertoValor }));
  }

  /**
   * Rola um teste de atributo puro (ex: Resistência, Mente).
   * @param {string} chave Chave do atributo em system.atributos (ex: "resistencia").
   */
  async rollAtributo(chave) {
    const atributo = this.system.atributos?.[chave];
    if (!atributo) return ui.notifications.error(`Atributo "${chave}" não encontrado.`);

    const label = game.i18n.localize(ODRITE.atributos[chave] ?? chave);
    return rolarTesteRollUnder({
      titulo: game.i18n.format("ODRITE.Rolagem.TesteAtributo", { atributo: label }),
      alvo: atributo.value,
      atributoLabel: label,
      modificadores: this._modificadoresBase(chave),
      tipoTeste: "atributo",
      atributoChave: chave,
      actor: this
    });
  }

  /**
   * Rola um teste de ataque com uma arma: d20 contra Força/Agilidade +
   * dado de treinamento (benefício em resultado 1). Exige um alvo targetado
   * (ou explícito, usado pelo contra-ataque automático do Aparar); em caso
   * de acerto, aplica dano automaticamente (ou abre o prompt de defesa).
   * @param {string} itemId
   * @param {Actor} [alvoExplicito]
   * @param {object} [opcoes]
   * @param {boolean} [opcoes.semManobra] Não consome Manobra de Combate nem
   *   contabiliza Fadiga por repetição — usado pelo contra-ataque do Aparar
   *   e por habilidades que concedem ataques livres.
   * @param {boolean} [opcoes.oportuno] O ataque é um Golpe Oportuno: Fácil (+2)
   *   e contado como manobra própria, não como Atacar.
   * @param {boolean} [opcoes.contraAtaque] Resposta a um golpe; não pode ser
   *   respondida com outra.
   * @param {boolean} [opcoes.semFiletar] O próprio ataque veio de Filetar, que
   *   só rende um.
   * @param {() => Promise<void>} [opcoes.aoConfirmar] Custo de quem concedeu o
   *   ataque, cobrado junto com os demais.
   */
  async rollAtaque(itemId, alvoExplicito = null, {
    semManobra = false, oportuno = false, contraAtaque = false, semFiletar = false, aoConfirmar
  } = {}) {
    const manobra = oportuno ? "golpeOportuno" : "atacar";
    const item = this.items.get(itemId);
    if (!item || item.type !== "arma") return ui.notifications.error("Arma não encontrada.");

    const impedimento = motivoArmaIndisponivel(this, item);
    if (impedimento) return ui.notifications.warn(impedimento);

    const tipoMunicao = item.system.tipoMunicao;

    // Um alvo Imobilizado só pode gastar Manobras tentando se libertar; um
    // ataque livre (contra-ataque do Aparar) não passa por essa restrição.
    if (!semManobra && !podeUsarManobra(this, manobra)) return;

    const alvo = alvoExplicito ?? obterAlvo();
    if (!alvo) return;

    // Manobra e munição são cobradas só depois da caixa de dificuldade, lá
    // embaixo: desistir da rolagem não pode custar o recurso.
    const cobrarCustos = async () => {
      await aoConfirmar?.();
      if (!semManobra) {
        desistirDasOfertas(this);
        await registrarUsoManobra(this, manobra, item.system.categoria);
      }
      if (tipoMunicao) {
        await this.update({
          [`system.recursos.municao.${tipoMunicao}`]: this.system.recursos.municao[tipoMunicao] - 1
        });
      }
    };

    if (item.system.exigeRecarga) {
      await item.update({ "system.carregada": false });
    }

    const golpe = await this._resolverTesteAtaque(item, alvo, "ataque", cobrarCustos, { oportuno, contraAtaque });

    if (!golpe) return;
    await oferecerDepoisDoAtaque(this, item, alvo, golpe, {
      // Só a Manobra Atacar abre o segundo golpe: nem Golpe Oportuno, nem
      // contra-ataque, nem o próprio segundo golpe.
      segundoAtaque: !semManobra && !oportuno,
      filetar: !semFiletar,
      contraAtaque
    });
  }

  /**
   * Rola o teste de acerto de uma arma ou manobra e resolve o resultado,
   * incluindo os efeitos do Dado de Treinamento. Separado de rollAtaque para
   * que uma rerrolagem concedida pelo Dado de Treinamento não volte a
   * consumir Manobra, munição ou carga da arma.
   * @param {Item} item
   * @param {Actor} alvo
   * @param {"ataque"|"manobra"} tipoTeste
   * @param {() => Promise<void>} [cobrarCustos] Cobra Manobra, munição e o que
   *   mais o golpe gastar. Chamado só depois da caixa de dificuldade, para
   *   desistir da rolagem não custar recurso. Numa rerrolagem do Dado de
   *   Treinamento não é repassado, então o custo não é cobrado duas vezes.
   * @param {{oportuno?: boolean, contraAtaque?: boolean, refazendo?: boolean}} [opcoes]
   * @returns {Promise<{defesa: ChatMessage|null, causouDano: boolean}|null>} Null
   *   quando o golpe foi cancelado ou terminou em Falha Absoluta, que encerra o
   *   turno. `defesa` é o card à espera da resposta do alvo, se o golpe abriu
   *   um; nesse caso o dano só se sabe depois dela.
   */
  async _resolverTesteAtaque(item, alvo, tipoTeste, cobrarCustos = async () => {}, opcoes = {}) {
    const atributoChave = item.system.atributo;
    const atributo = this.system.atributos?.[atributoChave];
    const label = game.i18n.localize(ODRITE.atributos[atributoChave] ?? atributoChave);
    const ehArma = item.type === "arma";
    const tipoAtaque = item.system.tipoAtaque;

    // Manobra marcada como conjuração entrega dano de Essência: o alvo não
    // pode Bloquear nem Mitigar, mesmo o golpe vindo de uma criatura.
    const origem = item.system.danoDeConjuracao ? "conjuracao" : "";

    // O dano é uma fórmula, então só é resolvido quando o golpe realmente
    // conecta: numa errada não faz sentido rolar (e anunciar) um dano que
    // ninguém vai sofrer. O mesmo vale para os bônus de conjuração ativos —
    // um bônus de uso único não pode ser gasto num ataque que errou.
    // Ajuste "bonusDanoArmas": soma fixa que vale só para arma empunhada, não
    // para manobra de criatura. Nunca deixa o dano final abaixo de zero.
    const bonusArma = ehArma ? game.settings.get("odrite", "bonusDanoArmas") : 0;

    const rolarDano = async () =>
      Math.max(0, await rolarValor(item.system.dano, this, {
        rotulo: game.i18n.format("ODRITE.Formula.DanoDe", { nome: item.name })
      }) + bonusArma) + await aplicarBonusDeDano(this, tipoAtaque);

    // Sem defesa a esperar, o golpe já teve desfecho; com ela, quem avisa é a
    // própria resolução da defesa.
    const { contraAtaque = false } = opcoes;
    const avisarGolpe = () =>
      Hooks.callAll("odrite.golpeRecebido", { alvo, atacante: this, tipoAtaque, contraAtaque });
    const errar = () => {
      Hooks.callAll("odrite.golpeFalhou", { alvo, atacante: this, contraAtaque });
      return { defesa: null, causouDano: false };
    };

    const acertar = async (extras = {}) => {
      const mensagem = await processarAcerto({
        atacante: this, alvo, dano: await rolarDano(), tipoAtaque, origem, contraAtaque, ...extras
      });
      if (mensagem?.getFlag("odrite", "defesaPendente")) return { defesa: mensagem, causouDano: false };
      avisarGolpe();
      return { defesa: null, causouDano: !!mensagem };
    };

    // Ataque adjacente contra alvo Imobilizado acerta sem teste de Acerto —
    // sem rolagem não há Acerto/Falha Absoluta nem Dado de Treinamento.
    if (acertoAutomaticoContra(alvo, tipoAtaque)) {
      await cobrarCustos();
      await ChatMessage.create({
        content: `<p>${game.i18n.format("ODRITE.Condicao.AcertoAutomatico", { atacante: this.name, alvo: alvo.name })}</p>`,
        speaker: ChatMessage.getSpeaker({ actor: this })
      });
      if (ehArma) await usarHabilidadesDeAtaque(this, alvo, item, null);
      await animarAtaque(this, item, alvo);
      return acertar();
    }

    // Ataque com arma não sofre a penalidade de armadura, mas sofre Fadiga e
    // Mácula como qualquer outro teste.
    const modificadores = this._modificadoresBase(atributoChave, { incluirPenalidadeArmadura: !ehArma });

    modificadores.push(...this._modificadoresMaestria(item));
    modificadores.push(...modificadoresContraAlvo(alvo, tipoAtaque, opcoes));

    let resultado = await rolarTesteRollUnder({
      titulo: game.i18n.format(
        ehArma ? "ODRITE.Rolagem.TesteAtaque" : "ODRITE.Rolagem.TesteManobra",
        ehArma ? { arma: item.name } : { manobra: item.name }
      ),
      alvo: atributo.value,
      atributoLabel: label,
      modificadores,
      tipoTeste,
      atributoChave,
      dadoSecundarioFaces: this.system.dadoTreinamento,
      dadoSecundarioLabel: game.i18n.localize("ODRITE.Rolagem.DadoTreinamento"),
      testeDeAcerto: true,
      antesDeRolar: cobrarCustos,
      actor: this
    });

    // Caixa de dificuldade cancelada: nada aconteceu e nada foi cobrado. Ao
    // refazer uma rolagem, desistir mantém o erro que já tinha acontecido.
    if (!resultado) return opcoes.refazendo ? errar() : null;

    if (ehArma) resultado = await usarHabilidadesDeAtaque(this, alvo, item, resultado);

    // `acertou` já cobre o Acerto Absoluto, então um ponto só basta — e fica
    // antes dos desfechos para o golpe aparecer junto da rolagem.
    if (resultado.acertou) await animarAtaque(this, item, alvo);

    if (resultado.acertoAbsoluto && resultado.resultadoSecundario === 1) {
      await processarAcertoFatal({ atacante: this, alvo });
      avisarGolpe();
      return { defesa: null, causouDano: true };
    }
    if (resultado.acertoAbsoluto) {
      if (ehArma) await concederIsencaoProximoAtaque(this);
      const dano = await processarAcertoAbsoluto({
        atacante: this, alvo, item, dano: await rolarDano(), tipoAtaque
      });
      avisarGolpe();
      return { defesa: null, causouDano: !!dano };
    }
    if (resultado.falhaAbsoluta) {
      await processarFalhaAbsoluta(this);
      errar();
      return null;
    }

    // Dado de Treinamento 1: refaz a rolagem na falha, ou concede um
    // benefício à escolha do atacante no acerto.
    if (resultado.resultadoSecundario === 1) {
      if (!resultado.acertou) {
        if (await perguntarRefazerAtaque()) {
          return this._resolverTesteAtaque(item, alvo, tipoTeste, undefined, { ...opcoes, refazendo: true });
        }
        return errar();
      }

      const escolha = await escolherBeneficioTreinamento(item);
      return acertar({
        item,
        aplicarPropriedadeArma: escolha === "propriedade",
        negarDefesa: escolha === "negarDefesa"
      });
    }

    return resultado.acertou ? acertar() : errar();
  }

  /**
   * Rola um teste de conjuração: mecânica própria de Bênção Divina / Pacto
   * Amaldiçoado, Dado de Refinamento e Duração — não usa o sistema genérico
   * de Acerto/Falha Absoluta de armas e manobras.
   * @param {string} itemId
   */
  async rollMagia(itemId) {
    const item = this.items.get(itemId);
    if (!item || item.type !== "magia") return ui.notifications.error("Magia não encontrada.");

    return resolverConjuracao(this, item);
  }

  /**
   * Usa uma habilidade, conforme a categoria dela:
   *
   * - passiva: efeito contínuo, nada a rolar nem a cobrar.
   * - ativa: não exige teste. O efeito simplesmente acontece e o personagem
   *   recebe 1 Ponto de Fadiga.
   * - conjuração: exige sucesso num teste de Conjuração para o efeito valer,
   *   e em troca não cobra Fadiga nenhuma.
   * @param {string} itemId
   */
  async rollHabilidade(itemId) {
    const item = this.items.get(itemId);
    if (!item || item.type !== "habilidade") return ui.notifications.error("Habilidade não encontrada.");

    const tipo = item.system.tipo;
    if (tipo === "passiva") return;

    let resultado = null;

    if (tipo === "conjuracao") {
      const atributo = this.system.atributos.conjuracao;
      resultado = await rolarTesteRollUnder({
        titulo: game.i18n.format("ODRITE.Rolagem.TesteHabilidade", { habilidade: item.name }),
        alvo: atributo.value,
        atributoLabel: game.i18n.localize(ODRITE.atributos.conjuracao),
        modificadores: this._modificadoresBase("conjuracao"),
        tipoTeste: "conjuracao",
        atributoChave: "conjuracao",
        testeDeAcerto: true,
        actor: this
      });
      if (!resultado) return;
    } else {
      await this.update({ "system.fadiga.value": this.system.fadiga.value + 1 });
      await ChatMessage.create({
        content: `<p>${game.i18n.format("ODRITE.Combate.HabilidadeAtivaUsada", {
          nome: this.name, habilidade: item.name
        })}</p>`,
        speaker: ChatMessage.getSpeaker({ actor: this })
      });
    }

    // Habilidade ativa não tem teste, então o efeito sempre se aplica; a de
    // conjuração depende do sucesso.
    const efeitoVale = tipo !== "conjuracao" || resultado.acertou;

    // Abençoar Escudo/Armadura: o efeito entra na lista de manutenção e cai
    // na primeira falha do teste no início da rodada.
    if (efeitoVale && item.system.reduzDesgaste) {
      await ativarManutencao(this, item);
    }

    if (efeitoVale && item.system.concedeCondicao) {
      await aplicarCondicao(this, {
        nome: item.system.condicaoNome || item.name,
        valor: item.system.condicaoValor,
        escopo: item.system.condicaoEscopo,
        atributoEspecifico: item.system.condicaoAtributoEspecifico,
        duracaoRodadas: item.system.condicaoDuracaoRodadas,
        permanente: item.system.condicaoPermanente
      });
    }

    return resultado;
  }

  /**
   * Rola um teste de ataque com uma manobra de combate de inimigo: d20
   * contra Força/Agilidade + dado de treinamento. Manobras não-ofensivas
   * não possuem teste de ataque. Exige um alvo targetado; em caso de
   * acerto, aplica dano automaticamente (ou abre o prompt de defesa).
   * @param {string} itemId
   * @param {Actor} [alvoExplicito]
   * @param {object} [opcoes]
   * @param {boolean} [opcoes.semManobra] Contra-ataque concedido por Aparar:
   *   não passa pelo porteiro nem consome Manobra de Combate.
   * @param {boolean} [opcoes.oportuno] O ataque é um Golpe Oportuno: Fácil (+2).
   * @param {boolean} [opcoes.contraAtaque] Resposta a um golpe; não pode ser
   *   respondida com outra.
   */
  async rollManobra(itemId, alvoExplicito = null, {
    semManobra = false, oportuno = false, contraAtaque = false
  } = {}) {
    const item = this.items.get(itemId);
    if (!item || item.type !== "manobra") return ui.notifications.error("Manobra não encontrada.");
    if (!item.system.ofensiva) return;

    // Manobra de inimigo declara o próprio preço em Manobras de Combate; a
    // Ceifa larga do Semeador custa 2, por exemplo.
    const custo = item.system.custo ?? 1;
    if (!semManobra && !podeUsarManobra(this, "atacar", custo)) return;

    const alvo = alvoExplicito ?? obterAlvo();
    if (!alvo) return;

    const cobrarCustos = async () => {
      if (!semManobra) await consumirManobraInimigo(this, custo);
    };

    return this._resolverTesteAtaque(item, alvo, "manobra", cobrarCustos, { oportuno, contraAtaque });
  }

  /**
   * Manobras que entram na tabela de ataque sorteado, indexadas pelo resultado
   * que as seleciona.
   * @returns {Map<number, Item>}
   */
  tabelaDeSorteio() {
    const tabela = new Map();
    for (const item of this.items) {
      if (item.type !== "manobra") continue;
      const face = item.system.sorteio;
      if (face > 0 && !tabela.has(face)) tabela.set(face, item);
    }
    return tabela;
  }

  /**
   * Ataque de inimigo que não escolhe o golpe: rola um dado do tamanho da
   * tabela e usa a manobra sorteada. O dado é rolado antes de qualquer outra
   * coisa para que o resultado apareça no chat mesmo que o ataque não siga
   * adiante (sem alvo, sem Manobra disponível).
   * @param {Actor} [alvoExplicito]
   */
  async rollAtaqueSorteado(alvoExplicito = null) {
    const tabela = this.tabelaDeSorteio();
    if (!tabela.size) {
      return ui.notifications.warn(game.i18n.localize("ODRITE.Aviso.SemTabelaSorteio"));
    }

    // Confere o orçamento antes de rolar: anunciar um sorteio que o porteiro
    // vai recusar depois só confundiria a mesa.
    if (!podeUsarManobra(this, "atacar")) return;

    const faces = Math.max(...tabela.keys());
    const roll = await new Roll(`1d${faces}`).evaluate();
    const escolhida = tabela.get(roll.total);

    await roll.toMessage({
      speaker: ChatMessage.getSpeaker({ actor: this }),
      flavor: escolhida
        ? game.i18n.format("ODRITE.Combate.AtaqueSorteado", { nome: this.name, manobra: escolhida.name })
        : game.i18n.format("ODRITE.Combate.AtaqueSorteadoVazio", { nome: this.name, resultado: roll.total })
    });

    // Uma lacuna na tabela (um resultado sem manobra cadastrada) é decisão de
    // quem montou a ficha, não erro: o resultado já foi anunciado e a Manobra
    // não é gasta.
    if (!escolhida) return null;

    return this.rollManobra(escolhida.id, alvoExplicito);
  }
}
