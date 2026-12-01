import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import EmailForm from "@/components/EmailForm";
import {
  MENSAGENS_OCR,
  TAMANHO_MAXIMO_PRINT,
  conferirImagem,
  dimensoesReduzidas,
  lerTextoDaImagem,
  limparTextoOcr,
} from "@/lib/ocr";

// ---------------------------------------------------------------------------
// tesseract.js falso: cada leitura fica pendente até o teste decidir.
// ---------------------------------------------------------------------------
type Logger = (m: { status: string; progress: number }) => void;
const leitor = vi.hoisted(() => ({
  logger: null as Logger | null,
  resolver: null as ((texto: string) => void) | null,
  rejeitar: null as ((erro: Error) => void) | null,
  terminate: null as unknown as ReturnType<typeof vi.fn<() => Promise<void>>>,
  createWorker: null as unknown as ReturnType<typeof vi.fn<(...args: unknown[]) => Promise<unknown>>>,
  idioma: "",
}));
vi.mock("tesseract.js", () => ({
  createWorker: (...args: unknown[]) => leitor.createWorker(...args),
}));

function prepararLeitor() {
  leitor.terminate = vi.fn(() => Promise.resolve());
  leitor.createWorker = vi.fn(async (...args: unknown[]) => {
    const [idioma, , opcoes] = args as [string, number, { logger: Logger }];
    leitor.idioma = idioma;
    leitor.logger = opcoes.logger;
    return {
      recognize: vi.fn(
        () =>
          new Promise((resolve, reject) => {
            leitor.resolver = (texto) => resolve({ data: { text: texto } });
            leitor.rejeitar = reject;
          }),
      ),
      terminate: leitor.terminate,
    };
  });
}

const TEXTO_PRINT =
  "De: Seu Banco <avisos@seubanco-atendimento.example>\nAssunto: Conta bloqueada\n\nConfirme seus dados   no link   abaixo.\n\n\n\nhttps://seubanco-atendimento.example";

const png = (tamanho = 100, nome = "print.png", tipo = "image/png") =>
  new File([new Uint8Array(tamanho)], nome, { type: tipo });

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

let criarUrl: ReturnType<typeof vi.fn>;
let revogarUrl: ReturnType<typeof vi.fn>;
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  prepararLeitor();
  push.mockReset();
  sessionStorage.clear();
  localStorage.clear();
  let contador = 0;
  criarUrl = vi.fn(() => `blob:http://localhost/imagem-${++contador}`);
  revogarUrl = vi.fn();
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: criarUrl, revokeObjectURL: revogarUrl }));
  fetchMock = vi.fn((url: string) =>
    url === "/api/limite"
      ? Promise.resolve(Response.json({ restantes: 5 }))
      : Promise.resolve(
          Response.json({
            veredito: "phishing",
            nota: 88,
            resumo: "É golpe.",
            indicios: [
              { titulo: "Pede dados", explicacao: "Não responda.", gravidade: "critico", trecho: null, origem: "ia" },
            ],
          }),
        ),
  );
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

// ---------------------------------------------------------------------------
// lib/ocr.ts
// ---------------------------------------------------------------------------
describe("validação de formato e tamanho", () => {
  test("aceita PNG e JPG", () => {
    expect(conferirImagem(png())).toBeNull();
    expect(conferirImagem(png(100, "foto.jpg", "image/jpeg"))).toBeNull();
    // celular que não informa o tipo: vale a extensão
    expect(conferirImagem(png(100, "foto.JPEG", ""))).toBeNull();
  });

  test("recusa outros formatos e arquivo vazio", () => {
    expect(conferirImagem(png(100, "foto.gif", "image/gif"))).toBe("formato");
    expect(conferirImagem(png(100, "foto.heic", "image/heic"))).toBe("formato");
    expect(conferirImagem(png(100, "email.pdf", "application/pdf"))).toBe("formato");
    expect(conferirImagem(png(100, "print.png", "text/plain"))).toBe("formato");
    expect(conferirImagem(png(0))).toBe("formato");
  });

  test("até 5 MB", () => {
    expect(conferirImagem(png(TAMANHO_MAXIMO_PRINT))).toBeNull();
    expect(conferirImagem(png(TAMANHO_MAXIMO_PRINT + 1))).toBe("tamanho");
  });

  test("arquivo recusado não carrega o leitor", async () => {
    expect(await lerTextoDaImagem(png(100, "a.gif", "image/gif"))).toEqual({ ok: false, erro: "formato" });
    expect(await lerTextoDaImagem(png(TAMANHO_MAXIMO_PRINT + 1))).toEqual({ ok: false, erro: "tamanho" });
    expect(leitor.createWorker).not.toHaveBeenCalled();
  });
});

describe("lerTextoDaImagem", () => {
  test("reduz só imagens com lado maior que 2000 px", () => {
    expect(dimensoesReduzidas(1080, 1920)).toEqual({ largura: 1080, altura: 1920 });
    expect(dimensoesReduzidas(1440, 3200)).toEqual({ largura: 900, altura: 2000 });
    expect(dimensoesReduzidas(4000, 3000)).toEqual({ largura: 2000, altura: 1500 });
  });

  test("lê em português, informa o progresso, limpa o texto e encerra o leitor", async () => {
    const progresso: unknown[] = [];
    const leitura = lerTextoDaImagem(png(), { onProgresso: (p) => progresso.push(p) });
    await waitFor(() => expect(leitor.resolver).not.toBeNull());
    expect(leitor.idioma).toBe("por");
    leitor.logger!({ status: "loading language traineddata", progress: 0.5 });
    leitor.logger!({ status: "recognizing text", progress: 0.456 });
    leitor.resolver!(TEXTO_PRINT);
    const resultado = await leitura;

    expect(resultado).toEqual({ ok: true, texto: limparTextoOcr(TEXTO_PRINT) });
    expect(limparTextoOcr(TEXTO_PRINT)).toContain("Confirme seus dados no link abaixo.\n\nhttps://");
    expect(progresso).toContainEqual({ etapa: "preparando", porcentagem: 50 });
    expect(progresso).toContainEqual({ etapa: "lendo", porcentagem: 46 });
    expect(leitor.terminate).toHaveBeenCalledTimes(1);
  });

  test("desfaz o '@' lido como '(Q' só em endereços de e-mail", () => {
    expect(limparTextoOcr("avisos(Qseubanco-atendimento.example")).toBe("avisos@seubanco-atendimento.example");
    expect(limparTextoOcr("De: Entregas <naoresponda(@entregas-rapidas.example>")).toBe(
      "De: Entregas <naoresponda@entregas-rapidas.example>",
    );
    expect(limparTextoOcr("Ligue (Quinta-feira) para o banco")).toBe("Ligue (Quinta-feira) para o banco");
    expect(limparTextoOcr("prazo(Qualquer dia)")).toBe("prazo(Qualquer dia)");
  });

  test("menos de 30 caracteres: imagem sem texto legível (e o leitor é encerrado)", async () => {
    const leitura = lerTextoDaImagem(png());
    await waitFor(() => expect(leitor.resolver).not.toBeNull());
    leitor.resolver!("  ~ ,. Ii |  \n\n ");
    expect(await leitura).toEqual({ ok: false, erro: "semTexto" });
    expect(leitor.terminate).toHaveBeenCalledTimes(1);
  });

  test("falha ao carregar o leitor", async () => {
    leitor.createWorker.mockRejectedValueOnce(new Error("rede"));
    expect(await lerTextoDaImagem(png())).toEqual({ ok: false, erro: "leitor" });
  });

  test("cancelar encerra o leitor na hora", async () => {
    const controle = new AbortController();
    const leitura = lerTextoDaImagem(png(), { signal: controle.signal });
    await waitFor(() => expect(leitor.resolver).not.toBeNull());
    controle.abort();
    expect(await leitura).toEqual({ ok: false, erro: "cancelado" });
    expect(leitor.terminate).toHaveBeenCalledTimes(1);
  });
});

// ---------------------------------------------------------------------------
// Aba "Enviar print"
// ---------------------------------------------------------------------------
function abrirAbaPrint() {
  fireEvent.click(screen.getByRole("tab", { name: "Enviar print" }));
}
const inputPrint = () =>
  screen.getByLabelText(/Arraste o print ou clique para escolher/) as HTMLInputElement;
const enviarPrint = (arquivo: File) => fireEvent.change(inputPrint(), { target: { files: [arquivo] } });

describe("aba Enviar print", () => {
  test("área de envio com accept PNG/JPG, sem capture e com o texto de apoio", () => {
    render(<EmailForm />);
    abrirAbaPrint();
    expect(inputPrint().accept).toBe("image/png,image/jpeg");
    expect(inputPrint().hasAttribute("capture")).toBe(false);
    expect(screen.getByText("PNG ou JPG · até 5 MB")).toBeDefined();
  });

  test("o tesseract.js só é pedido quando a aba é usada", () => {
    render(<EmailForm />);
    abrirAbaPrint();
    expect(leitor.createWorker).not.toHaveBeenCalled();
  });

  test("progresso → texto editável com miniatura → análise do texto conferido", async () => {
    render(<EmailForm />);
    abrirAbaPrint();
    enviarPrint(png());

    await waitFor(() => expect(leitor.logger).not.toBeNull());
    act(() => leitor.logger!({ status: "recognizing text", progress: 0.45 }));
    expect(screen.getByText("Lendo o texto da imagem… 45%")).toBeDefined();
    expect(screen.getByRole("button", { name: "Cancelar leitura" })).toBeDefined();
    // durante a leitura ainda não dá para analisar
    expect(screen.getByRole("button", { name: /Analisar e-mail/ })).toHaveProperty("disabled", true);

    await act(async () => leitor.resolver!(TEXTO_PRINT));
    const campo = (await screen.findByLabelText("Texto lido do print")) as HTMLTextAreaElement;
    expect(campo.value).toBe(limparTextoOcr(TEXTO_PRINT));
    expect(screen.getByText(MENSAGENS_OCR.conferir)).toBeDefined();
    const miniatura = screen.getByRole("img", { name: "Miniatura do print enviado" }) as HTMLImageElement;
    expect(miniatura.getAttribute("src")).toBe("blob:http://localhost/imagem-1");
    expect(leitor.terminate).toHaveBeenCalled();

    fireEvent.change(campo, { target: { value: campo.value.replace("Conta bloqueada", "Conta bloqueada hoje") } });
    fireEvent.click(screen.getByRole("button", { name: /Analisar e-mail/ }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/resultado"));
    const chamada = fetchMock.mock.calls.find(([url]) => url === "/api/analisar")!;
    const corpo = JSON.parse((chamada[1] as RequestInit).body as string);
    expect(Object.keys(corpo)).toEqual(["texto"]);
    expect(corpo.texto).toContain("Assunto: Conta bloqueada hoje");

    // nada da imagem ou do texto no storage
    const guardado = JSON.stringify({ ...sessionStorage }) + JSON.stringify({ ...localStorage });
    expect(guardado).not.toMatch(/seubanco|blob:/);
  });

  test("imagem sem texto legível mostra o erro", async () => {
    render(<EmailForm />);
    abrirAbaPrint();
    enviarPrint(png());
    await waitFor(() => expect(leitor.resolver).not.toBeNull());
    await act(async () => leitor.resolver!("ab"));
    expect((await screen.findByRole("alert")).textContent).toBe(MENSAGENS_OCR.semTexto);
    expect(criarUrl).not.toHaveBeenCalled();
  });

  test("erros de formato, tamanho e falha do leitor", async () => {
    render(<EmailForm />);
    abrirAbaPrint();
    enviarPrint(png(100, "email.webp", "image/webp"));
    expect((await screen.findByRole("alert")).textContent).toBe(MENSAGENS_OCR.formato);

    enviarPrint(png(TAMANHO_MAXIMO_PRINT + 1));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe(MENSAGENS_OCR.tamanho));

    leitor.createWorker.mockRejectedValueOnce(new Error("sem internet"));
    enviarPrint(png());
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe(MENSAGENS_OCR.leitor));
  });

  test("cancelar volta para a área de envio e encerra o leitor", async () => {
    render(<EmailForm />);
    abrirAbaPrint();
    enviarPrint(png());
    await waitFor(() => expect(leitor.resolver).not.toBeNull());
    fireEvent.click(screen.getByRole("button", { name: "Cancelar leitura" }));
    await waitFor(() => expect(leitor.terminate).toHaveBeenCalled());
    expect(inputPrint()).toBeDefined();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByLabelText("Texto lido do print")).toBeNull();
  });

  test("a URL da miniatura é revogada ao trocar de imagem e ao sair da página", async () => {
    const { unmount } = render(<EmailForm />);
    abrirAbaPrint();
    enviarPrint(png());
    await waitFor(() => expect(leitor.resolver).not.toBeNull());
    await act(async () => leitor.resolver!(TEXTO_PRINT));
    await screen.findByLabelText("Texto lido do print");

    fireEvent.click(screen.getByRole("button", { name: "Escolher outra imagem" }));
    expect(revogarUrl).toHaveBeenCalledWith("blob:http://localhost/imagem-1");

    leitor.resolver = null;
    enviarPrint(png());
    await waitFor(() => expect(leitor.resolver).not.toBeNull());
    await act(async () => leitor.resolver!(TEXTO_PRINT));
    await screen.findByLabelText("Texto lido do print");
    unmount();
    expect(revogarUrl).toHaveBeenCalledWith("blob:http://localhost/imagem-2");
    expect(criarUrl).toHaveBeenCalledTimes(revogarUrl.mock.calls.length);
  });
});
