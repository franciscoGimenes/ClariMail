/**
 * Leitura do texto de um print (OCR) NO NAVEGADOR, com tesseract.js (História 8).
 *
 * A imagem nunca sai do aparelho e não gasta a cota do Gemini: aqui ela vira
 * texto, que a pessoa confere e que segue o fluxo normal do formulário.
 *
 * - O tesseract.js só é baixado quando a aba "Enviar print" é usada
 *   (import dinâmico), para não pesar a página inicial.
 * - O leitor (worker) é encerrado depois de cada leitura, inclusive em
 *   erro ou cancelamento.
 * - O programa de leitura e os dados do idioma português vêm do CDN padrão do
 *   tesseract.js (download de código e dados); a imagem e o texto não são enviados.
 * - Privacidade (CLAUDE.md): nada de console.log, storage ou URL com a imagem
 *   ou o texto. As mensagens de erro são fixas.
 */
import { MIN_CARACTERES } from "@/lib/validacao";

export const TAMANHO_MAXIMO_PRINT = 5 * 1024 * 1024; // 5 MB
export const LADO_MAXIMO_PX = 2000;
export const TIPOS_PRINT = ["image/png", "image/jpeg"] as const;

export const MENSAGENS_OCR = {
  formato:
    "Este arquivo não é uma imagem PNG ou JPG. Envie o print nesses formatos.",
  tamanho:
    "A imagem passou de 5 MB. Envie um print menor ou recorte só a parte do e-mail.",
  semTexto:
    "Não conseguimos ler texto suficiente nesta imagem. Envie um print mais nítido, com o texto do e-mail bem visível, ou copie e cole o texto na aba “Colar texto”.",
  leitor:
    "Não conseguimos carregar o leitor de imagens. Confira sua internet e tente de novo, ou copie e cole o texto na aba “Colar texto”.",
  conferir:
    "Confira o texto abaixo. A leitura automática pode errar letras, principalmente em endereços de sites.",
} as const;

export type ErroOcr = "formato" | "tamanho" | "semTexto" | "leitor";

export type ProgressoOcr = {
  etapa: "preparando" | "lendo";
  /** 0 a 100 */
  porcentagem: number;
};

export type ResultadoOcr =
  | { ok: true; texto: string }
  | { ok: false; erro: ErroOcr }
  | { ok: false; erro: "cancelado" };

/** Confere tipo e tamanho antes de ler a imagem. */
export function conferirImagem(arquivo: { name: string; type: string; size: number }): ErroOcr | null {
  const tipoOk = arquivo.type
    ? (TIPOS_PRINT as readonly string[]).includes(arquivo.type)
    : /\.(png|jpe?g)$/i.test(arquivo.name); // alguns celulares não informam o tipo
  if (!tipoOk || arquivo.size === 0) return "formato";
  if (arquivo.size > TAMANHO_MAXIMO_PRINT) return "tamanho";
  return null;
}

/** Novas dimensões para o lado maior ficar em até `maximo` pixels. */
export function dimensoesReduzidas(
  largura: number,
  altura: number,
  maximo: number = LADO_MAXIMO_PX,
): { largura: number; altura: number } {
  const maior = Math.max(largura, altura);
  if (maior <= maximo) return { largura, altura };
  const escala = maximo / maior;
  return {
    largura: Math.max(1, Math.round(largura * escala)),
    altura: Math.max(1, Math.round(altura * escala)),
  };
}

/**
 * Reduz imagens muito grandes num canvas (mais rápido no celular).
 * Imagens pequenas, ou navegadores sem createImageBitmap, seguem como estão.
 * Lança erro se a imagem não puder ser aberta (arquivo danificado).
 */
async function prepararImagem(arquivo: Blob): Promise<Blob | HTMLCanvasElement> {
  if (typeof createImageBitmap !== "function") return arquivo;
  const bitmap = await createImageBitmap(arquivo);
  try {
    const { largura, altura } = dimensoesReduzidas(bitmap.width, bitmap.height);
    if (largura === bitmap.width && altura === bitmap.height) return arquivo;
    const canvas = document.createElement("canvas");
    canvas.width = largura;
    canvas.height = altura;
    const contexto = canvas.getContext("2d");
    if (!contexto) return arquivo;
    contexto.drawImage(bitmap, 0, 0, largura, altura);
    return canvas;
  } finally {
    bitmap.close();
  }
}

/**
 * Arruma o texto lido: tira espaços sobrando e linhas em branco repetidas.
 * Também desfaz um erro comum do leitor, que lê o "@" de e-mails como "(Q"
 * ou "(@" (visto nos prints de tests/fixtures/prints). A troca só acontece
 * entre um nome e um site ("avisos(Qbanco.example"), para não mexer em texto comum.
 */
export function limparTextoOcr(texto: string): string {
  return texto
    .replace(/([\w.+-])\((?:Q|@)(?=[\w-]+(?:\.[\w-]+)+)/g, "$1@")
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t ]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

class Cancelado extends Error {}

/**
 * Lê o texto de um print. Chame `signal.abort()` para cancelar: o leitor é
 * encerrado na hora e o resultado é { ok: false, erro: "cancelado" }.
 */
export async function lerTextoDaImagem(
  arquivo: File,
  { onProgresso, signal }: { onProgresso?: (p: ProgressoOcr) => void; signal?: AbortSignal } = {},
): Promise<ResultadoOcr> {
  const erro = conferirImagem(arquivo);
  if (erro) return { ok: false, erro };

  type Leitor = Awaited<ReturnType<typeof import("tesseract.js")["createWorker"]>>;
  // Guardamos a promessa (e não só o leitor) para encerrar também um leitor
  // que ainda estava sendo criado quando a pessoa cancelou.
  let promessaLeitor: Promise<Leitor> | null = null;
  let encerrado = false;
  const encerrar = () => {
    if (encerrado || !promessaLeitor) return;
    encerrado = true;
    promessaLeitor.then((leitor) => leitor.terminate()).catch(() => {});
  };

  // Rejeita assim que a pessoa cancelar, mesmo no meio de um passo demorado.
  let aoCancelar: () => void = () => {};
  const cancelamento = new Promise<never>((_, rejeitar) => {
    aoCancelar = () => {
      encerrar();
      rejeitar(new Cancelado());
    };
    if (signal?.aborted) aoCancelar();
    else signal?.addEventListener("abort", aoCancelar, { once: true });
  });
  cancelamento.catch(() => {});
  const ouCancelar = <T,>(promessa: Promise<T>) => Promise.race([promessa, cancelamento]);

  try {
    onProgresso?.({ etapa: "preparando", porcentagem: 0 });

    let imagem: Blob | HTMLCanvasElement;
    try {
      imagem = await ouCancelar(prepararImagem(arquivo));
    } catch (motivo) {
      if (motivo instanceof Cancelado) throw motivo;
      return { ok: false, erro: "formato" };
    }

    try {
      const tesseract = await ouCancelar(import("tesseract.js"));
      promessaLeitor = tesseract.createWorker("por", 1, {
          logger: (mensagem) => {
            const porcentagem = Math.round((mensagem.progress ?? 0) * 100);
            onProgresso?.(
              mensagem.status === "recognizing text"
                ? { etapa: "lendo", porcentagem }
                : { etapa: "preparando", porcentagem },
            );
          },
          // Sem errorHandler, erros do worker iriam para o console.
          errorHandler: () => {},
        });
      // Se a pessoa cancelou durante o import, encerra o leitor recém-pedido.
      if (signal?.aborted) encerrar();
      await ouCancelar(promessaLeitor);
    } catch (motivo) {
      if (motivo instanceof Cancelado) throw motivo;
      return { ok: false, erro: "leitor" };
    }

    let textoLido: string;
    try {
      const leitor = await promessaLeitor;
      const { data } = await ouCancelar(leitor.recognize(imagem));
      textoLido = data.text ?? "";
    } catch (motivo) {
      if (motivo instanceof Cancelado) throw motivo;
      // Imagem que o leitor não consegue processar: tratamos como sem texto.
      return { ok: false, erro: "semTexto" };
    }

    const texto = limparTextoOcr(textoLido);
    if (texto.length < MIN_CARACTERES) return { ok: false, erro: "semTexto" };
    return { ok: true, texto };
  } catch (motivo) {
    if (motivo instanceof Cancelado) return { ok: false, erro: "cancelado" };
    return { ok: false, erro: "leitor" };
  } finally {
    signal?.removeEventListener("abort", aoCancelar);
    encerrar();
  }
}
