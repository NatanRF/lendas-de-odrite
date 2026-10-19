/**
 * Gera os arquivos-fonte do compêndio Bestiário a partir das fichas do
 * documento de regras.
 *
 * Os ids são derivados de uma semente fixa para que rodar de novo produza
 * exatamente os mesmos arquivos — sem isso, cada execução geraria um diff
 * inteiro no compêndio.
 *
 * Os itens de cada ficha ficam dentro de uma função: assim os ids são sorteados
 * em bloco, ficha por ficha, e acrescentar uma ficha no fim da lista não
 * desloca os ids das anteriores.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DESTINO = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "packs", "_source", "bestiario");

const ALFABETO = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
let semente = 20260921;
const aleatorio = () => {
  semente = (semente * 1103515245 + 12345) & 0x7fffffff;
  return semente / 0x7fffffff;
};
const novoId = () => Array.from({ length: 16 }, () => ALFABETO[Math.floor(aleatorio() * ALFABETO.length)]).join("");

const stats = () => ({
  systemId: "odrite", systemVersion: "0.6.0", coreVersion: "14",
  createdTime: 1789000000000, modifiedTime: 1789000000000, lastModifiedBy: null
});
const base = () => ({ effects: [], folder: null, sort: 0, ownership: { default: 0 }, flags: {}, _stats: stats() });

const manobra = (
  name,
  { dano = 0, custo = 1, propriedade = "", descricao = "", defensiva = false, sorteio = 0,
    tipoDefesa = "", durabilidade = 0, tipoAtaque = "corpoACorpo", danoDeConjuracao = false } = {}
) => ({
  _id: novoId(), name, type: "manobra",
  img: defensiva ? "icons/svg/shield.svg" : "icons/svg/sword.svg",
  system: {
    ofensiva: !defensiva, defensiva, tipoAtaque, dano: String(dano),
    custo, propriedade, descricao, sorteio, tipoDefesa, danoDeConjuracao,
    durabilidade: { value: durabilidade, max: durabilidade }
  },
  ...base()
});

const habilidade = (name, descricao) => ({
  _id: novoId(), name, type: "habilidadeInimigo", img: "icons/svg/aura.svg",
  system: { descricao }, ...base()
});

const armadura = (name, durabilidade, penalidade = 0) => ({
  _id: novoId(), name, type: "armadura", img: "icons/svg/statue.svg",
  system: { tipo: name, preco: 0, forcaMinima: 0, penalidade, durabilidade: { value: durabilidade, max: durabilidade } },
  ...base()
});

// Arte da ficha. Avatar e token são campos normais do ator, então entram no
// compêndio compilado e acompanham a ficha em qualquer mundo — desde que o
// arquivo more dentro do sistema, como os ícones de arma já fazem.
const SEM_ARTE = "icons/svg/mystery-man.svg";
const arteDoSistema = (arquivo) => (arquivo ? `systems/odrite/assets/bestiario/${arquivo}` : SEM_ARTE);

const atributos = (forca, agilidade, resistencia, mente, influencia, sentidos, conjuracao) => ({
  forca: { value: forca }, agilidade: { value: agilidade }, resistencia: { value: resistencia },
  mente: { value: mente }, influencia: { value: influencia }, sentidos: { value: sentidos },
  conjuracao: { value: conjuracao }
});

const esquivar = () => manobra("Esquivar", {
  defensiva: true, tipoDefesa: "esquivar",
  descricao: "Manobra Defensiva. Teste de Agilidade: sucesso anula o dano, falha reduz à metade. Contra ataque à distância é Muito Difícil (-4)."
});
const aparar = () => manobra("Aparar", {
  defensiva: true, tipoDefesa: "aparar",
  descricao: "Manobra Defensiva. Teste de Agilidade: na falha sofre o dano inteiro; no sucesso anula o dano e a arma perde d4 de Durabilidade. Se não quebrar, contra-ataca sem gastar Manobra. Só contra ataque corpo a corpo."
});

const SANGRIA = (quem, grau) =>
  `Os ataques ${quem} contra um alvo que já esteja Sangrando são considerados ${grau} e causam 1 ponto de dano adicional.<br><em>Custo: Nenhum</em>`;
const GOLPE_DUPLA =
  "Se outro membro da Lâmina de Sangue estiver adjacente ao mesmo alvo, este ataque é considerado Fácil (+2).<br><em>Custo: Nenhum</em>";

const FICHAS = [
  {
    arquivo: "varnithrax", name: "Varnithrax", categoria: "Novato",
    vitalidade: 12, deslocamento: 12, manobrasPorRodada: 3, dadoTreinamento: 12,
    atributos: atributos(10, 14, 7, 4, 2, 12, 4),
    itens: () => [
      manobra("Mordida/Garras", { dano: 4, propriedade: "Sangrar" }),
      manobra("Investida", { dano: 4, propriedade: "Sangrar", descricao: "Move até o Deslocamento máximo em direção ao alvo e ataca ao encerrar o movimento adjacente a ele." }),
      manobra("Garras Corrosivas", { dano: 5, propriedade: "Quebrar" }),
      esquivar(),
      habilidade("Emboscada na Névoa", "Quando escondido pela névoa, os ataques do Varnithrax são considerados Fáceis (+2). Ao atacar um inimigo dentro da névoa, causa 1 ponto de dano adicional.<br><em>Custo: Nenhum</em>")
    ]
  },
  {
    arquivo: "lamina-de-sangue-membro", name: "Lâmina de Sangue, membro", categoria: "Novato",
    vitalidade: 6, deslocamento: 10, manobrasPorRodada: 3, dadoTreinamento: 10,
    atributos: atributos(10, 8, 8, 6, 6, 8, 2),
    itens: () => [
      manobra("Adaga", { dano: 2, propriedade: "Sangrar", durabilidade: 4, descricao: "Alcance: adjacente ou até 10 metros." }),
      esquivar(),
      armadura("Armadura Leve", 5),
      habilidade("Sangria", SANGRIA("deste membro", "Fáceis (+2)")),
      habilidade("Golpe em dupla", GOLPE_DUPLA),
      habilidade("Rasgar e recuar", "Ataca e em seguida se afasta até 4 metros sem provocar Golpe Oportuno.<br><em>Custo: Nenhum</em>"),
      habilidade("Como ele luta", "Um bando de Lâminas de Sangue não distribui ataques. Assim que alguém começa a sangrar, todos passam a atacar essa pessoa, porque é onde Sangria funciona.")
    ]
  },
  {
    arquivo: "lamina-de-sangue-lider", name: "Lâmina de Sangue, líder", categoria: "Veterano",
    vitalidade: 10, deslocamento: 10, manobrasPorRodada: 3, dadoTreinamento: 8,
    atributos: atributos(12, 10, 10, 8, 8, 10, 2),
    itens: () => [
      manobra("Espada", { dano: 4, propriedade: "Sangrar", durabilidade: 6, descricao: "Alcance: adjacente." }),
      manobra("Corte de tendão", { descricao: "O deslocamento do alvo é reduzido à metade até o fim do combate." }),
      esquivar(), aparar(),
      armadura("Armadura Leve", 5),
      habilidade("Sangria", SANGRIA("desta Lâmina", "Fáceis (+2)")),
      habilidade("Golpe em dupla", GOLPE_DUPLA),
      habilidade("Leitura de guarda", "Se o alvo usou alguma Manobra Defensiva na rodada anterior, o ataque desta Lâmina contra ele é considerado Fácil (+2).<br><em>Custo: Nenhum</em>"),
      habilidade("Como ele luta", "Corte de tendão abre quase todo combate, porque ninguém foge de um cerco com o Deslocamento pela metade, e o bando depende de cercar.<br><br>Leitura de guarda existe para que a defesa não seja resposta automática. Um personagem que aparou na rodada passada é justamente quem ele vai atacar agora.")
    ]
  },
  {
    arquivo: "capitao-carmesim", name: "Capitão Carmesim", categoria: "Campeão",
    vitalidade: 18, deslocamento: 10, manobrasPorRodada: 5, dadoTreinamento: 8,
    atributos: atributos(12, 10, 12, 10, 12, 10, 2),
    itens: () => [
      manobra("Espada Longa", { dano: 6, propriedade: "Sangrar", durabilidade: 8, descricao: "Alcance: adjacente. Duas mãos." }),
      manobra("Ordem de corte", { descricao: "Aponta um alvo à vista e o nomeia em voz alta. Até o fim da rodada, todos os membros da célula que atacarem esse alvo tratam o ataque como Fácil (+2)." }),
      esquivar(), aparar(),
      armadura("Armadura Média", 8, 2),
      habilidade("Disciplina carmesim", "Enquanto o Capitão estiver de pé e consciente, nenhum membro da célula recua, foge ou aceita negociar, por pior que a luta esteja.<br><em>Custo: Nenhum</em>"),
      habilidade("Sangria", SANGRIA("do Capitão", "Muito Fáceis (+4)")),
      habilidade("Primeiro corte", "Uma vez por combate, ao acertar um ataque, aplica a propriedade Sangrar automaticamente, sem necessidade de rolar o dado de treinamento.<br><em>Custo: Nenhum</em>"),
      habilidade("Como ele luta", "A primeira rodada é quase sempre Primeiro corte no personagem que parecer mais frágil, seguido de Ordem de corte no mesmo alvo.<br><br>Ele apara sempre que pode, porque o contra-ataque de Aparar não gasta Manobra. O mestre deve usá-la até a Espada Longa ficar perto de quebrar.<br><br>Ele não foge e não se rende. Um capitão que perde a célula e volta vivo responde às outras células, e ele sabe como isso termina.")
    ]
  },
  {
    arquivo: "drashkar", name: "Drashkar, a Chama que Lembra", categoria: "Campeão",
    // O campo de Deslocamento é um número só; fica o de terra, e o de voo
    // está na habilidade "Voo", porque é ele que o Voo rasante consome.
    vitalidade: 32, deslocamento: 8, manobrasPorRodada: 5, dadoTreinamento: 6,
    atributos: atributos(16, 14, 18, 14, 12, 16, 16),
    itens: () => [
      manobra("Sopro de cinzas", {
        dano: 20, propriedade: "Amaldiçoar", sorteio: 1,
        descricao: "<strong>Resultado 1 do d4 de ataque.</strong> Só pode ser usado em terra. Atinge tudo em uma linha reta de 8 metros à frente, com 2 metros de largura, e <strong>não exige Teste de Acerto</strong> — o sistema ainda rola um; trate o acerto como automático. Cada alvo na linha pode responder com uma Manobra Defensiva.<br><br>Se o resultado 1 sair enquanto Drashkar estiver voando, ela pousa e nada mais acontece nesta Manobra.<br><br>Se ela já estiver em terra, inspira. As cinzas ao redor param de subir e se recolhem na direção dela, e todas as criaturas na linha percebem isso. O Sopro acontece na primeira Manobra do turno seguinte, automaticamente, sem nova rolagem no d4.<br><br>Enquanto o Sopro estiver carregado, o resultado 1 é tratado como resultado 2."
      }),
      manobra("Garras", { dano: 14, propriedade: "Mutilar", sorteio: 2, descricao: "<strong>Resultado 2 do d4 de ataque.</strong>" }),
      manobra("Voo rasante", {
        dano: 10, propriedade: "Mutilar", sorteio: 3,
        descricao: "<strong>Resultado 3 do d4 de ataque.</strong> Move até o Deslocamento de voo (14 metros) e ataca ao encerrar o movimento, sem provocar Golpe Oportuno."
      }),
      manobra("Golpe de asa", {
        dano: 7, propriedade: "Derrubar", sorteio: 4,
        descricao: "<strong>Resultado 4 do d4 de ataque.</strong> Empurra o alvo 4 metros para longe."
      }),
      manobra("Alçar voo", { descricao: "Voltar ao ar é uma Manobra Movimentar e provoca Golpe Oportuno. Sair sem provocar exige Desvencilhar antes, ou seja, duas Manobras.<br><em>Custo: 1MC</em>" }),
      esquivar(),
      armadura("Couraça de brasa", 10),
      habilidade("Como ela ataca", "Drashkar não escolhe como ataca. Sempre que gastar uma Manobra para atacar, role 1d4 e aplique o resultado. Cada ataque custa 1MC.<br><br>1 — Sopro de cinzas (dano 20, Amaldiçoar)<br>2 — Garras (dano 14, Mutilar)<br>3 — Voo rasante (dano 10, Mutilar)<br>4 — Golpe de asa (dano 7, Derrubar)"),
      habilidade("Voo", "Deslocamento de 8 metros em terra e 14 metros voando.<br><em>Custo: Nenhum</em>"),
      habilidade("Manto de brasas", "Qualquer criatura que acerte Drashkar com um ataque corpo a corpo sofre 2 pontos de dano.<br><em>Custo: Nenhum</em>"),
      habilidade("Maldição Maior", "A irradiação de uma Lanterna de Essência não causa dano a Drashkar. Porém, enquanto estiver dentro da área iluminada, todos os seus testes são considerados Difíceis (-2) e ela não pode aplicar a Propriedade de seus ataques.<br><em>Custo: Nenhum</em>"),
      habilidade("Reacende", "Uma vez por combate, ao ser reduzida a 0 Pontos de Vitalidade, Drashkar volta a arder com metade dos Pontos de Vitalidade. Ao fazer isso perde a habilidade Manto de brasas e a Couraça de brasa é destruída.<br><em>Custo: Nenhum</em>"),
      habilidade("Como ela luta", "O mestre não escolhe os ataques dela, o d4 escolhe. Isso tira do mestre a decisão de quando usar o golpe mais forte e acelera o turno, porque não há deliberação.<br><br>Ela divide as cinco Manobras entre atacar e aguentar. Três ataques e duas defesas é o padrão.<br><br>Ela evita o chão, e o próprio golpe mais forte a obriga a descer. No ar ela é difícil de alcançar. Em terra ela é cercável e custa duas Manobras para escapar, e é onde o Sopro acontece. Um grupo que a force a pousar está ganhando, exceto quando ela pousa porque quis.<br><br>A inspiração deve ser descrita sempre. O fogo dela encolhe, o ar é puxado para dentro daquela boca e a temperatura cai. A mesa precisa entender, sem ser avisada pela regra, que sair da linha é a única coisa que importa naquele momento.<br><br>Ela não negocia e não recua. Não por coragem. O que fala através do fogo não tem para onde voltar.<br><br>Quando Reacende, o fogo apaga e o que sobra é a carcaça escura, ainda de pé. Ela deixa de queimar quem a toca e deixa de poder Mitigar. A segunda metade do combate é mais rápida e mais desesperada para os dois lados.")
    ]
  },
  {
    arquivo: "morvhask", name: "Morvhask, o Que Não Dorme", categoria: "Herói",
    avatar: "morvhask.webp", token: "morvhask-token.webp", tamanho: 2,
    vitalidade: 70, deslocamento: 12, manobrasPorRodada: 5, dadoTreinamento: 4,
    atributos: atributos(18, 16, 18, 18, 10, 18, 14),
    itens: () => [
      manobra("Convergência", {
        propriedade: "Amaldiçoar", sorteio: 1,
        descricao: "<strong>Resultado 1 do d4 de ataque.</strong> Os quatro olhos voltam-se de uma vez para um único alvo. <strong>Não exige Teste de Acerto e não causa dano</strong> — o sistema ainda rola o acerto e anuncia dano 0; o que vale é o teste do alvo. O alvo deve ser bem sucedido em um teste de Mente ou sofre o efeito dos quatro olhos até o fim da rodada seguinte e recebe 1 Ponto de Mácula."
      }),
      manobra("Chifres", { dano: 16, propriedade: "Mutilar", sorteio: 2, descricao: "<strong>Resultado 2 do d4 de ataque.</strong> Baixa a cabeça e investe." }),
      manobra("Braço-lança", { dano: 12, propriedade: "Sangrar", sorteio: 3, descricao: "<strong>Resultado 3 do d4 de ataque.</strong> Estende um braço até 10 metros e puxa o alvo para adjacente a si." }),
      // As Garras ósseas são a Proteção Natural da ficha: é a Durabilidade
      // delas que Aparar consome, por isso ela vive aqui e não numa armadura.
      manobra("Garras", {
        dano: 8, propriedade: "Sangrar", sorteio: 4, durabilidade: 12,
        descricao: "<strong>Resultado 4 do d4 de ataque.</strong> Dois braços sobre o mesmo alvo.<br><br>Garras ósseas, Durabilidade 12: os braços alongados terminam em lâminas de osso e são o que permite a Manobra Aparar."
      }),
      esquivar(), aparar(),
      habilidade("Os Quatro Olhos", "No início do combate, Morvhask fixa cada um de seus quatro olhos em uma criatura à vista. Pode colocar mais de um olho na mesma criatura.<br><br>Cada olho permanece onde está até que Morvhask gaste 1MC para refixar quantos olhos quiser, ou até que o alvo quebre a linha de visão.<br><br><strong>O que pesa</strong> — as Manobras de Combate por rodada do alvo caem de 3 para 2.<br><strong>O que duvida</strong> — todos os testes do alvo são considerados Difíceis (-2).<br><strong>O que vigia</strong> — ao final de cada rodada, o alvo recebe 1 Ponto de Fadiga.<br><strong>O que abre</strong> — ao final de cada rodada, o alvo deve ser bem sucedido em um teste de Mente ou receber 1 Ponto de Mácula.<br><em>Custo: Nenhum para fixar no início; 1MC para refixar</em>"),
      habilidade("Desviar o olhar (reação dos personagens)", "No início do seu turno, você pode declarar que não está olhando para Morvhask. A declaração vale até o início do seu próximo turno.<br><br>Enquanto não estiver olhando, você ignora o efeito de todos os olhos sobre você. Em troca, seus Testes de Acerto contra Morvhask são Muito Difíceis (-4) e Esquivar dos ataques dela é Difícil (-2)."),
      habilidade("Sacudir o olhar (reação dos personagens)", "Você pode gastar 1MC e ser bem sucedido em um teste de Mente para expulsar um olho fixado em você. Aquele olho fica apagado até que Morvhask o refixe."),
      habilidade("Escalada", "Deslocamento de 12 metros, e escala paredes e tetos sem custo adicional.<br><em>Custo: Nenhum</em>"),
      habilidade("Maldição Antiga", "A irradiação de uma Lanterna de Essência não tem efeito algum sobre Morvhask. Não causa dano, não impõe dificuldade e não impede suas Propriedades.<br><em>Custo: Nenhum</em>"),
      habilidade("Não dorme", "Morvhask não pode ser surpreendida e não sofre o efeito de Emboscada.<br><em>Custo: Nenhum</em>"),
      habilidade("Olhar que não se quebra", "Ao ser reduzida à metade ou menos de seus Pontos de Vitalidade, refixar os olhos deixa de custar Manobra. A partir daí ela refixa todos os quatro no início de cada rodada, de graça.<br><em>Custo: Nenhum</em>"),
      habilidade("Como ela luta", "Ela distribui os olhos e não concentra. Um olho em cada personagem é o início padrão, e é o que torna a luta insuportável de um jeito difuso. Concentrar dois ou três olhos em alguém é decisão para quando aquele personagem for claramente a peça que sustenta o grupo.<br><br>O olho que pesa vai no que mais ataca e o olho que duvida vai no conjurador. São as duas colocações que mais doem.<br><br>Ela refixa quando alguém desvia o olhar. Gastar 1MC para mover um olho de quem está de costas para quem está olhando é quase sempre a melhor Manobra que ela tem. Isso ensina à mesa que desviar não é solução permanente, é alívio temporário.<br><br>Ela não persegue, ela chama. O Braço-lança existe para trazer as pessoas de volta ao alcance dos olhos. O combate deve ser conduzido como se o grupo estivesse entrando em algo, e não enfrentando algo.<br><br>Ela não emite som. Nada do que ela faz tem ruído, nem o movimento nem os ataques. O silêncio é a descrição mais útil que o mestre tem nessa luta.<br><br>Descreva os olhos por quem eles estão olhando, e não por eles mesmos. Em vez de dizer que ela tem quatro olhos vermelhos, diga a cada jogador que um deles está nele, e que continua nele enquanto a cena avança.<br><br>Quando ela chega à metade, pare de pedir a Manobra. Os olhos simplesmente passam a trocar de alvo toda rodada, e ninguém mais consegue se esconder desviando.")
    ]
  },

  // --- Filhos da Maldição ---------------------------------------------------
  // Três graus da mesma seita. O documento diz que eles inscrevem as marcas
  // voluntariamente e que "cada cicatriz os aproxima da perfeição prometida",
  // então a progressão entre os graus é a quantidade de maldição no corpo.
  {
    arquivo: "filho-da-maldicao-marcado", name: "Filho da Maldição, Marcado", categoria: "Veterano",
    avatar: "marcado.webp", token: "marcado-token.webp",
    vitalidade: 12, deslocamento: 10, manobrasPorRodada: 3, dadoTreinamento: 8,
    atributos: atributos(10, 10, 12, 8, 6, 8, 8),
    itens: () => [
      manobra("Adaga ritual", { dano: 3, propriedade: "Sangrar", durabilidade: 4, descricao: "Alcance: adjacente. A lâmina é usada tanto nos sacrifícios quanto nas próprias cicatrizes." }),
      manobra("Oferecer a dor", {
        descricao: "O Marcado abre um corte novo em si mesmo e perde 2 Pontos de Vitalidade. Até o fim da rodada, seus ataques são considerados Fáceis (+2).<br><em>Custo: 1MC</em>"
      }),
      esquivar(),
      armadura("Vestes endurecidas", 4),
      habilidade("Cicatrizes votivas", "Cada marca é uma oferta aceita. Enquanto estiver com metade ou menos de seus Pontos de Vitalidade, os ataques do Marcado aplicam a propriedade Amaldiçoar.<br><em>Custo: Nenhum</em>"),
      habilidade("Não há recuo", "Um Filho da Maldição não foge, não se rende e não negocia. Morrer no rito é o resultado esperado, não o fracasso.<br><em>Custo: Nenhum</em>"),
      habilidade("O coro", "Para cada outro Filho da Maldição consciente a até 6 metros, este Marcado recebe +1 no Valor Alvo dos seus testes de Acerto, até no máximo +3.<br><em>Custo: Nenhum</em>"),
      habilidade("Como ele luta", "O Marcado é inimigo de bando, não de duelo. Use de três a cinco contra um grupo de 20 de experiência, e deixe que O coro faça o trabalho: separados eles erram muito, juntos eles acertam demais. O grupo que entender isso vai tentar quebrar a formação, e é essa a luta.<br><br>Oferecer a dor é a decisão que torna o Marcado desagradável. Ele gasta a própria Vitalidade para acertar, o que significa que machucá-lo não o deixa mais cauteloso, deixa mais perigoso.<br><br>Cicatrizes votivas muda a conta na segunda metade do combate. Um Marcado ferido passa a entregar Pontos de Mácula, e Mácula não sai com descanso. O grupo precisa decidir se termina o ferido primeiro ou se aceita a marca.")
    ]
  },
  {
    arquivo: "filho-da-maldicao-celebrante", name: "Filho da Maldição, Celebrante", categoria: "Campeão",
    avatar: "celebrante.webp", token: "celebrante-token.webp",
    vitalidade: 20, deslocamento: 10, manobrasPorRodada: 5, dadoTreinamento: 8,
    atributos: atributos(10, 10, 12, 12, 12, 10, 14),
    itens: () => [
      manobra("Foice cerimonial", { dano: 5, propriedade: "Sangrar", durabilidade: 6, descricao: "Alcance: adjacente. Duas mãos." }),
      manobra("Toque da Mácula", {
        dano: 4, propriedade: "Amaldiçoar", tipoAtaque: "distancia", danoDeConjuracao: true,
        descricao: "Alcance: 10 metros. Um fio de escuridão sai da palma aberta e encosta no alvo. Dano de conjuração: não pode ser Bloqueado nem Mitigado."
      }),
      manobra("Litania do Fim", {
        descricao: "O Celebrante entoa o nome do que está do outro lado. Até o fim da rodada, todos os Filhos da Maldição à vista tratam seus ataques como Fáceis (+2).<br><em>Custo: 1MC</em>"
      }),
      esquivar(), aparar(),
      armadura("Mantos rituais", 6),
      habilidade("Conduzir o rito", "Enquanto o Celebrante estiver consciente, qualquer Filho da Maldição a até 10 metros dele repete um teste falhado uma vez por combate.<br><em>Custo: Nenhum</em>"),
      habilidade("Colher a alma", "Quando um Filho da Maldição cai a 0 Pontos de Vitalidade a até 10 metros, o Celebrante recupera 3 Pontos de Vitalidade e sua próxima conjuração é considerada Fácil (+2).<br><em>Custo: Nenhum</em>"),
      habilidade("Não há recuo", "Um Filho da Maldição não foge, não se rende e não negocia.<br><em>Custo: Nenhum</em>"),
      habilidade("Como ele luta", "O Celebrante nunca aparece sozinho. Dois ou três Marcados ao lado dele desafiam um grupo de 30 de experiência, e a graça está em Colher a alma: matar os capangas alimenta o chefe. O grupo descobre isso na segunda vez que acontece, e aí precisa escolher entre limpar o campo e perder tempo, ou ir direto no Celebrante cercado.<br><br>Ele fica atrás e usa Toque da Mácula, que não pode ser bloqueado nem mitigado. Quem tem escudo e armadura descobre que não serve de nada aqui, e precisa Esquivar ou fechar distância.<br><br>Litania do Fim deve ser usada na rodada em que os Marcados estiverem todos em alcance, não na primeira oportunidade.")
    ]
  },
  {
    arquivo: "filho-da-maldicao-abridor", name: "Filho da Maldição, Abridor de Portais", categoria: "Mestre",
    avatar: "abridor.webp", token: "abridor-token.webp",
    vitalidade: 30, deslocamento: 10, manobrasPorRodada: 5, dadoTreinamento: 6,
    atributos: atributos(12, 10, 14, 14, 14, 12, 16),
    itens: () => [
      manobra("Cajado de ossos", { dano: 6, propriedade: "Debilitar", durabilidade: 8, descricao: "Alcance: adjacente. Duas mãos." }),
      manobra("Lança da fenda", {
        dano: 8, propriedade: "Amaldiçoar", tipoAtaque: "distancia", danoDeConjuracao: true,
        descricao: "Alcance: 15 metros. Uma lasca do outro plano atravessa o ar e some dentro do alvo. Dano de conjuração: não pode ser Bloqueado nem Mitigado."
      }),
      manobra("Rasgar o véu", {
        tipoAtaque: "distancia",
        descricao: "Abre uma fenda de 2 metros num ponto à vista até 15 metros. Toda criatura que começar seu turno adjacente à fenda deve ser bem sucedida em um teste de Mente ou receber 1 Ponto de Mácula. A fenda dura até o fim do combate ou até o Abridor cair.<br><em>Custo: 1MC</em>"
      }),
      manobra("Chamado através", {
        descricao: "Uma vez por combate. Pela fenda aberta atravessa 1 criatura do Plano Amaldiçoado, à escolha do mestre, que age a partir da rodada seguinte.<br><em>Custo: 1MC — exige uma fenda aberta</em>"
      }),
      esquivar(), aparar(),
      armadura("Placas rituais", 8, 2),
      habilidade("Marca completa", "O corpo do Abridor é mais maldição que carne. A irradiação de uma Lanterna de Essência não o fere, mas enquanto estiver na área iluminada ele não pode usar Rasgar o véu nem Chamado através.<br><em>Custo: Nenhum</em>"),
      habilidade("Conduzir o rito", "Enquanto o Abridor estiver consciente, qualquer Filho da Maldição a até 10 metros dele repete um teste falhado uma vez por combate.<br><em>Custo: Nenhum</em>"),
      habilidade("Colher a alma", "Quando um Filho da Maldição cai a 0 Pontos de Vitalidade a até 10 metros, o Abridor recupera 4 Pontos de Vitalidade.<br><em>Custo: Nenhum</em>"),
      habilidade("O que já atravessou", "Ao ser reduzido a 0 Pontos de Vitalidade, a fenda aberta não se fecha. Ela permanece até o fim da cena, e quem terminar o turno adjacente a ela continua fazendo o teste de Mente.<br><em>Custo: Nenhum</em>"),
      habilidade("Como ele luta", "O Abridor desafia um grupo de 40 de experiência acompanhado de um Celebrante e três ou quatro Marcados. Sozinho ele é um conjurador frágil de corpo a corpo; o que o torna um chefe é a célula inteira em volta.<br><br>A primeira Manobra do combate é sempre Rasgar o véu, e a fenda deve ser colocada onde o grupo vai querer estar, não longe deles. O combate inteiro gira em torno de disputar aquele espaço.<br><br>Ele não persegue. Mantém distância, usa Lança da fenda e deixa os Marcados segurarem a linha. Quando eles caem, Colher a alma devolve Vitalidade, então o grupo que limpa os capangas primeiro está alimentando o chefe.<br><br>A Lanterna de Essência é a resposta que o grupo precisa descobrir. Ela não machuca o Abridor, mas desliga a fenda — e sem a fenda ele é só um homem velho com um cajado.<br><br>O que já atravessou existe para que matá-lo não seja o fim limpo. A fenda continua lá depois que o corpo cai, e alguém vai ter que decidir o que fazer com ela.")
    ]
  }
];

fs.mkdirSync(DESTINO, { recursive: true });

for (const ficha of FICHAS) {
  // O id do ator vem antes dos itens para que o bloco de ids de cada ficha
  // seja contíguo — ver o comentário no topo do arquivo.
  const id = novoId();
  const itens = ficha.itens();

  // O compilador desce nos itens embutidos e exige _key em cada um, no mesmo
  // formato que o extrator produz: !actors.items!<idAtor>.<idItem>.
  for (const item of itens) item._key = `!actors.items!${id}.${item._id}`;

  const avatar = arteDoSistema(ficha.avatar);
  const token = arteDoSistema(ficha.token ?? ficha.avatar);

  const doc = {
    _id: id, _key: `!actors!${id}`, name: ficha.name, type: "inimigo",
    img: avatar,
    system: {
      vitalidade: { value: ficha.vitalidade, max: ficha.vitalidade },
      deslocamento: ficha.deslocamento,
      manobrasPorRodada: ficha.manobrasPorRodada,
      dadoTreinamento: ficha.dadoTreinamento,
      atributos: ficha.atributos
    },
    prototypeToken: {
      name: ficha.name, actorLink: false, disposition: -1,
      // Em quadrados da grade. Omitir deixa no padrão 1x1.
      width: ficha.tamanho ?? 1,
      height: ficha.tamanho ?? 1,
      texture: { src: token }
    },
    items: itens,
    ...base(),
    // A Categoria do documento não tem campo no modelo; fica como flag para
    // não se perder e poder virar campo depois.
    flags: { odrite: { categoria: ficha.categoria } }
  };

  fs.writeFileSync(path.join(DESTINO, `${ficha.arquivo}.json`), `${JSON.stringify(doc, null, 2)}\n`);
  console.log(`${ficha.name.padEnd(30)} vit ${String(ficha.vitalidade).padStart(2)} | d${ficha.dadoTreinamento} | ${itens.length} itens`);
}
