/**
 * Dicas sobre os golpes mais comuns por e-mail no Brasil (página /dicas).
 *
 * Regras de conteúdo (as mesmas do PROMPT_SISTEMA em lib/prompt.ts):
 * - linguagem simples, falando com "você", sem termos técnicos;
 * - sem estatísticas e sem links externos (há teste que falha se aparecer endereço de site);
 * - só marcas genéricas nos exemplos ("seu banco", "a transportadora"),
 *   nunca nomes de empresas reais.
 */

export type DicaGolpe = {
  /** Identificador usado como âncora na página (/dicas#id). */
  id: string;
  titulo: string;
  /** 1 a 2 frases. */
  comoChega: string;
  /** Frase curta típica desse golpe. */
  exemplo: string;
  /** 2 a 3 itens. */
  sinais: string[];
  /** 2 a 3 itens. */
  comoSeProteger: string[];
};

export const DICAS_GOLPES: DicaGolpe[] = [
  {
    id: "falsa-central-do-banco",
    titulo: "Falsa central do banco",
    comoChega:
      "Você recebe um e-mail que parece ser do seu banco, avisando sobre uma compra estranha ou um problema na sua conta. Ele pede que você clique em um link ou ligue para um número para resolver.",
    exemplo:
      "Identificamos uma compra suspeita no seu cartão. Clique aqui e confirme seus dados para cancelar.",
    sinais: [
      "Pede sua senha, o código que chega por mensagem ou os números do cartão.",
      "Diz que é urgente e que sua conta será bloqueada se você não agir logo.",
      "Traz um telefone ou link diferente dos que aparecem no seu cartão ou no aplicativo do banco.",
    ],
    comoSeProteger: [
      "Nunca passe senha ou código por e-mail, link ou telefone. O banco não pede isso.",
      "Não clique no link. Abra o aplicativo do banco ou ligue para o número que está atrás do seu cartão.",
      "Se ficou em dúvida, vá até a sua agência ou peça ajuda a alguém de confiança.",
    ],
  },
  {
    id: "falsa-entrega-com-taxa",
    titulo: "Falsa entrega com taxa",
    comoChega:
      "Chega um aviso de que uma encomenda sua está parada nos Correios ou na transportadora. Para liberar a entrega, pedem que você pague uma pequena taxa.",
    exemplo:
      "Sua encomenda está retida. Pague a taxa de R$ 12,90 em até 24 horas para não ser devolvida.",
    sinais: [
      "Fala de uma encomenda que você não lembra de ter comprado.",
      "Cobra um valor baixo, por Pix ou boleto, para liberar a entrega.",
      "Dá um prazo curto para pagar.",
    ],
    comoSeProteger: [
      "Confira a entrega no site ou aplicativo da loja onde você comprou, sem usar o link do e-mail.",
      "Não pague taxa pedida por e-mail. Se houver algo a pagar, a loja avisa pelo canal dela.",
    ],
  },
  {
    id: "premio-ou-sorteio",
    titulo: "Prêmio ou sorteio que você não pediu",
    comoChega:
      "O e-mail diz que você ganhou um prêmio, um sorteio ou um presente. Para receber, pedem seus dados ou o pagamento de uma taxa.",
    exemplo:
      "Parabéns! Você foi sorteado e ganhou um celular novo. Pague só o frete para receber.",
    sinais: [
      "Você não se inscreveu em nenhum sorteio ou promoção.",
      "Pede dinheiro para frete, imposto ou taxa antes de entregar o prêmio.",
      "Pede seu CPF, dados do cartão ou dados bancários.",
    ],
    comoSeProteger: [
      "Desconfie de prêmio que você não pediu. Quem ganha um prêmio de verdade não paga para recebê-lo.",
      "Não envie dados pessoais nem faça pagamentos. Apague a mensagem.",
    ],
  },
  {
    id: "cobranca-ou-boleto-falso",
    titulo: "Cobrança ou boleto falso",
    comoChega:
      "Você recebe uma cobrança de uma conta que parece real, como luz, telefone ou uma compra, com um boleto ou código de Pix já pronto para pagar.",
    exemplo:
      "Sua fatura está em atraso. Pague o boleto em anexo hoje para evitar o corte do serviço.",
    sinais: [
      "Cobra algo que você não reconhece ou que já pagou.",
      "Na hora de pagar, o nome de quem recebe não é o da empresa que diz cobrar.",
      "Ameaça cortar o serviço ou colocar seu nome em lista de devedores.",
    ],
    comoSeProteger: [
      "Antes de pagar, confira o nome de quem vai receber o dinheiro na tela do banco.",
      "Pegue a segunda via da conta no site ou aplicativo oficial da empresa, nunca pelo e-mail.",
      "Se tiver dúvida, ligue para a empresa pelo número que está em uma conta antiga.",
    ],
  },
  {
    id: "conta-suspensa-em-assinatura",
    titulo: "Conta suspensa em serviço de assinatura",
    comoChega:
      "O e-mail diz que sua assinatura de filmes, músicas ou outro serviço foi suspensa porque o pagamento não passou. Ele pede que você atualize os dados do cartão.",
    exemplo:
      "Não conseguimos processar seu pagamento. Atualize seu cartão agora para não perder o acesso.",
    sinais: [
      "Pede que você digite os dados do cartão por um link do e-mail.",
      "Começa com uma saudação genérica, como \"Prezado cliente\", sem o seu nome.",
      "Fala de um serviço que você nem assina.",
    ],
    comoSeProteger: [
      "Abra o aplicativo do serviço do jeito de sempre e veja se há algum aviso por lá.",
      "Nunca digite os dados do cartão a partir de um link recebido por e-mail.",
    ],
  },
  {
    id: "falso-orgao-publico",
    titulo: "Falso órgão público",
    comoChega:
      "Chega uma mensagem em nome da Receita Federal, do Detran ou do gov.br falando de multa, imposto atrasado ou CPF irregular. Ela pede que você clique em um link para regularizar.",
    exemplo:
      "Seu CPF está irregular. Regularize hoje para evitar o bloqueio dos seus documentos.",
    sinais: [
      "Ameaça bloquear seu CPF, documentos ou carteira de motorista.",
      "Cobra multa ou imposto por Pix ou boleto enviado por e-mail.",
      "Pede que você baixe um arquivo ou clique em um link para ver a pendência.",
    ],
    comoSeProteger: [
      "Órgãos públicos não cobram por e-mail. Consulte pendências só nos aplicativos ou sites oficiais do governo, digitando o endereço você mesmo.",
      "Não baixe arquivos nem clique em links desse tipo de mensagem.",
    ],
  },
];

/** Bloco "Caiu em um golpe?", no fim da página /dicas. */
export const PASSOS_CAIU_EM_GOLPE: string[] = [
  "Fale com o seu banco o quanto antes, pelo aplicativo, pelo telefone que está atrás do cartão ou na agência. Conte o que aconteceu e peça para bloquear o cartão ou contestar o pagamento.",
  "Troque as senhas que você possa ter passado, como a do e-mail e a do banco, e não use a mesma senha em vários lugares.",
  "Registre um boletim de ocorrência na delegacia ou pela delegacia on-line do seu estado. Guarde o e-mail e os comprovantes.",
  "Avise a família e os amigos, porque os golpistas podem tentar enganar outras pessoas usando o seu nome.",
];

/** Golpes mostrados na prévia da página inicial. */
export const DICAS_PREVIA = DICAS_GOLPES.slice(0, 3);
