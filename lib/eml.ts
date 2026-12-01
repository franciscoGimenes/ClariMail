/**
 * Leitura de arquivos .eml NO NAVEGADOR (História 7).
 *
 * O arquivo nunca vai para o servidor: aqui ele vira texto no formato que
 * lib/links.ts já entende ("De:", "Assunto:", "Data:", corpo, "Anexos:"),
 * e esse texto segue o fluxo normal do formulário.
 *
 * Privacidade (CLAUDE.md): o conteúdo fica só em memória. Nada de
 * console.log, storage ou URL, e as mensagens de erro são fixas, sem
 * nenhum pedaço do arquivo.
 *
 * Segurança: o HTML é lido com DOMParser, que monta um documento inerte
 * (não executa scripts nem carrega imagens), e nunca é inserido na página.
 * Anexos não são abertos nem lidos: só o nome e o tipo são listados.
 */
import PostalMime, { type Address, type Email } from "postal-mime";
import { MAX_CARACTERES } from "@/lib/validacao";

export const TAMANHO_MAXIMO_EML = 5 * 1024 * 1024; // 5 MB

export const MENSAGENS_EML = {
  extensao:
    "Este arquivo não é um e-mail .eml. Escolha um arquivo que termine em .eml.",
  tamanho:
    "O arquivo passou de 5 MB. Escolha outro e-mail ou copie e cole o texto na aba “Colar texto”.",
  invalido:
    "Não conseguimos ler este arquivo como e-mail. Ele pode estar vazio ou danificado. Baixe o e-mail de novo ou copie e cole o texto na aba “Colar texto”.",
  longo: "O e-mail é longo; analisaremos só o começo dele.",
} as const;

export type ErroEml = "extensao" | "tamanho" | "invalido";

export type EmlLido = {
  /** Texto montado, pronto para o campo e para a análise. */
  texto: string;
  remetente: { nome: string; endereco: string } | null;
  assunto: string;
  /** Quantidade de links diferentes no corpo. */
  quantidadeLinks: number;
  anexos: { nome: string; tipo: string }[];
  /** true quando o corpo foi cortado para caber no limite de caracteres. */
  cortado: boolean;
};

export type ResultadoEml = { ok: true; eml: EmlLido } | { ok: false; erro: ErroEml };

/** Confere nome e tamanho antes de ler o arquivo. */
export function conferirArquivo(arquivo: { name: string; size: number }): ErroEml | null {
  if (!/\.eml$/i.test(arquivo.name)) return "extensao";
  if (arquivo.size > TAMANHO_MAXIMO_EML) return "tamanho";
  if (arquivo.size === 0) return "invalido";
  return null;
}

/** Lê um File (do input ou do arrastar e soltar) e monta o texto. */
export async function lerArquivoEml(arquivo: File): Promise<ResultadoEml> {
  const erro = conferirArquivo(arquivo);
  if (erro) return { ok: false, erro };
  try {
    return await lerEml(await arquivo.arrayBuffer());
  } catch {
    return { ok: false, erro: "invalido" };
  }
}

/** Lê o conteúdo bruto de um .eml e monta o texto para análise. */
export async function lerEml(bruto: ArrayBuffer | Uint8Array | string): Promise<ResultadoEml> {
  const bytes = typeof bruto === "string" ? new TextEncoder().encode(bruto) : new Uint8Array(bruto);
  if (bytes.length === 0 || bytes.length > TAMANHO_MAXIMO_EML || pareceBinario(bytes)) {
    return { ok: false, erro: "invalido" };
  }

  let email: Email;
  try {
    // Anexos chegam como ArrayBuffer e nunca são decodificados aqui.
    email = await PostalMime.parse(bytes, { attachmentEncoding: "arraybuffer" });
  } catch {
    return { ok: false, erro: "invalido" };
  }

  const remetente = primeiroEndereco(email.from);
  const assunto = limparLinha(email.subject ?? "");
  // Um e-mail de verdade tem pelo menos remetente ou assunto.
  if (!remetente && !assunto) return { ok: false, erro: "invalido" };

  const corpo = extrairCorpo(email, bytes);
  const anexos = (email.attachments ?? []).map((anexo) => ({
    nome: limparLinha(anexo.filename ?? "") || "sem nome",
    tipo: limparLinha(anexo.mimeType || "tipo desconhecido"),
  }));

  const { texto, cortado } = montarTexto({
    remetente,
    assunto,
    data: formatarData(email.date),
    corpo,
    anexos,
  });

  return {
    ok: true,
    eml: { texto, remetente, assunto, quantidadeLinks: contarLinks(corpo), anexos, cortado },
  };
}

// ---------------------------------------------------------------------------
// Montagem do texto
// ---------------------------------------------------------------------------

type PartesTexto = {
  remetente: { nome: string; endereco: string } | null;
  assunto: string;
  data: string;
  corpo: string;
  anexos: { nome: string; tipo: string }[];
};

/**
 * Formato lido por lib/links.ts:
 *   De: Nome <email>
 *   Assunto: ...
 *   Data: ...
 *   (linha em branco)
 *   corpo
 *   (linha em branco)
 *   Anexos: nome (tipo), ...
 * Se passar do limite, só o corpo é cortado; cabeçalho e anexos ficam.
 */
export function montarTexto(
  partes: PartesTexto,
  limite: number = MAX_CARACTERES,
): { texto: string; cortado: boolean } {
  const cabecalho: string[] = [];
  if (partes.remetente) cabecalho.push(`De: ${formatarRemetente(partes.remetente)}`);
  if (partes.assunto) cabecalho.push(`Assunto: ${partes.assunto}`);
  if (partes.data) cabecalho.push(`Data: ${partes.data}`);

  const inicio = `${cabecalho.join("\n")}\n\n`;
  const fim = partes.anexos.length
    ? `\n\nAnexos: ${partes.anexos.map((a) => `${a.nome} (${a.tipo})`).join(", ")}`
    : "";

  const corpo = partes.corpo.trim();
  const espaco = limite - inicio.length - fim.length;
  if (corpo.length <= espaco) {
    return { texto: `${inicio}${corpo}${fim}`, cortado: false };
  }
  const reticencias = " […]";
  const corte = cortarNoEspaco(corpo, Math.max(0, espaco - reticencias.length));
  // Se nem o cabeçalho couber (assunto ou anexos enormes), corta o total.
  const texto = `${inicio}${corte}${reticencias}${fim}`.slice(0, limite);
  return { texto, cortado: true };
}

export function formatarRemetente(remetente: { nome: string; endereco: string }): string {
  if (!remetente.endereco) return remetente.nome;
  return remetente.nome ? `${remetente.nome} <${remetente.endereco}>` : remetente.endereco;
}

function cortarNoEspaco(texto: string, tamanho: number): string {
  if (texto.length <= tamanho) return texto;
  const corte = texto.slice(0, tamanho);
  const ultimoEspaco = corte.search(/\s\S*$/);
  return (ultimoEspaco > tamanho * 0.8 ? corte.slice(0, ultimoEspaco) : corte).trimEnd();
}

function primeiroEndereco(endereco: Address | undefined): EmlLido["remetente"] {
  if (!endereco) return null;
  const caixa = endereco.group ? endereco.group[0] : endereco;
  if (!caixa) return null;
  const nome = limparLinha(caixa.name ?? "").replace(/^["']|["']$/g, "");
  const enderecoEmail = limparLinha(caixa.address ?? "");
  if (!nome && !enderecoEmail) return null;
  return { nome, endereco: enderecoEmail };
}

function formatarData(data: string | undefined): string {
  if (!data) return "";
  const quando = new Date(data);
  if (Number.isNaN(quando.getTime())) return limparLinha(data);
  return new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "America/Sao_Paulo",
  }).format(quando);
}

/** Cabeçalhos viram uma linha só, sem caracteres de controle. */
function limparLinha(texto: string): string {
  return texto.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();
}

function contarLinks(corpo: string): number {
  const links = corpo.match(/\bhttps?:\/\/[^\s<>"'()]+/gi) ?? [];
  return new Set(links.map((link) => link.replace(/[.,;:!?]+$/, ""))).size;
}

/** Arquivo binário (zip, imagem, PDF renomeado) tem bytes nulos logo no começo. */
function pareceBinario(bytes: Uint8Array): boolean {
  const inicio = bytes.subarray(0, 4096);
  return inicio.includes(0);
}

// ---------------------------------------------------------------------------
// Corpo
// ---------------------------------------------------------------------------

/**
 * Prefere o text/plain. A postal-mime sempre preenche `text`, mesmo quando
 * o e-mail só tem HTML (ela converte sozinha). Por isso olhamos se há uma
 * parte text/plain de verdade; se não houver, convertemos o HTML com
 * DOMParser, mantendo o endereço real de cada link.
 */
function extrairCorpo(email: Email, bytes: Uint8Array): string {
  const temTextoPuro = Boolean(email.text?.trim()) && (!email.html || temParteTextoPuro(bytes));
  const corpo = temTextoPuro ? email.text! : email.html ? htmlParaTexto(email.html) : "";
  return normalizarCorpo(corpo);
}

/**
 * Há uma parte text/plain que não é anexo? Sem Content-Type no topo, o
 * padrão do e-mail também é text/plain.
 */
function temParteTextoPuro(bytes: Uint8Array): boolean {
  const bruto = new TextDecoder("latin1").decode(bytes);
  const blocos = bruto.split(/\r?\n\r?\n/);
  return blocos.some((bloco) => {
    const cabecalhos = bloco.replace(/\r?\n[ \t]+/g, " ");
    return (
      /^content-type:[ \t]*text\/plain\b/im.test(cabecalhos) &&
      !/^content-disposition:[ \t]*attachment\b/im.test(cabecalhos)
    );
  });
}

function normalizarCorpo(texto: string): string {
  return texto
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .replace(/[ \t ]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const BLOCOS = new Set([
  "ADDRESS", "ARTICLE", "ASIDE", "BLOCKQUOTE", "DIV", "DL", "DT", "DD", "FIELDSET",
  "FIGURE", "FOOTER", "FORM", "H1", "H2", "H3", "H4", "H5", "H6", "HEADER", "HR",
  "LI", "MAIN", "NAV", "OL", "P", "PRE", "SECTION", "TABLE", "TR", "UL",
]);
const IGNORADOS = new Set(["SCRIPT", "STYLE", "HEAD", "NOSCRIPT", "TEMPLATE", "TITLE", "SVG", "IFRAME", "OBJECT"]);

/**
 * Converte HTML em texto sem executar nada. Cada link vira
 * "texto do link (https://endereco-real)", para a análise de links ver o
 * destino verdadeiro mesmo quando o texto mostra outro endereço.
 */
export function htmlParaTexto(html: string): string {
  const documento = new DOMParser().parseFromString(html, "text/html");
  const partes: string[] = [];

  function percorrer(no: Node) {
    if (no.nodeType === Node.TEXT_NODE) {
      partes.push((no.textContent ?? "").replace(/\s+/g, " "));
      return;
    }
    if (no.nodeType !== Node.ELEMENT_NODE) return;
    const elemento = no as Element;
    const tag = elemento.tagName.toUpperCase();
    if (IGNORADOS.has(tag)) return;
    if (tag === "BR") {
      partes.push("\n");
      return;
    }
    if (tag === "IMG") {
      const alt = elemento.getAttribute("alt")?.trim();
      if (alt) partes.push(` ${alt} `);
      return;
    }

    const bloco = BLOCOS.has(tag);
    if (bloco) partes.push("\n");
    if (tag === "LI") partes.push("- ");
    if (tag === "TD" || tag === "TH") partes.push(" ");

    if (tag === "A") {
      const inicio = partes.length;
      elemento.childNodes.forEach(percorrer);
      const textoLink = partes.splice(inicio).join("").replace(/\s+/g, " ").trim();
      const destino = (elemento.getAttribute("href") ?? "").trim();
      if (/^https?:\/\//i.test(destino)) {
        partes.push(textoLink && textoLink !== destino ? `${textoLink} (${destino})` : destino);
      } else {
        partes.push(textoLink);
      }
    } else {
      elemento.childNodes.forEach(percorrer);
    }

    if (bloco) partes.push("\n");
  }

  percorrer(documento.body ?? documento.documentElement);
  return partes
    .join("")
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
