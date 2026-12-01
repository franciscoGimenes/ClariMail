import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import EmailForm from "@/components/EmailForm";
import { MENSAGENS_EML, TAMANHO_MAXIMO_EML } from "@/lib/eml";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

const PASTA = join(__dirname, "..", "tests", "fixtures", "eml");
const fixture = (nome: string) =>
  new File([readFileSync(join(PASTA, nome))], nome, { type: "message/rfc822" });

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  push.mockReset();
  sessionStorage.clear();
  localStorage.clear();
  fetchMock = vi.fn((url: string) =>
    url === "/api/limite"
      ? Promise.resolve(Response.json({ restantes: 5 }))
      : Promise.reject(new Error("sem resposta")),
  );
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const aba = (nome: RegExp) => screen.getByRole("tab", { name: nome });

function abrirAbaEml() {
  fireEvent.click(aba(/Enviar arquivo \.eml/));
}

function inputArquivo() {
  return screen.getByLabelText(/Arraste o arquivo ou clique para escolher/) as HTMLInputElement;
}

async function enviar(arquivo: File) {
  fireEvent.change(inputArquivo(), { target: { files: [arquivo] } });
}

describe("abas", () => {
  test("tablist com as três abas, a primeira selecionada e ligada ao seu painel", () => {
    render(<EmailForm />);
    const lista = screen.getByRole("tablist", { name: "Como enviar o e-mail" });
    const abas = within(lista).getAllByRole("tab");
    expect(abas.map((a) => a.textContent)).toEqual(["Colar texto", "Enviar arquivo .eml", "Enviar print"]);
    expect(abas[0].getAttribute("aria-selected")).toBe("true");
    expect(abas[1].getAttribute("aria-selected")).toBe("false");
    // só a aba ativa entra na ordem do Tab
    expect(abas[0].tabIndex).toBe(0);
    expect(abas[1].tabIndex).toBe(-1);
    expect(abas[2].tabIndex).toBe(-1);

    const painel = screen.getByRole("tabpanel");
    expect(painel.id).toBe(abas[0].getAttribute("aria-controls"));
    expect(painel.getAttribute("aria-labelledby")).toBe(abas[0].id);
    expect(within(painel).getByLabelText("Conteúdo do e-mail")).toBeDefined();
  });

  test("setas, Home e End trocam a aba e movem o foco", () => {
    render(<EmailForm />);
    const colar = aba(/Colar texto/);
    const eml = aba(/Enviar arquivo/);
    colar.focus();

    fireEvent.keyDown(colar, { key: "ArrowRight" });
    expect(eml.getAttribute("aria-selected")).toBe("true");
    expect(document.activeElement).toBe(eml);
    expect(screen.getByRole("tabpanel").getAttribute("aria-labelledby")).toBe(eml.id);

    const print = aba(/Enviar print/);
    fireEvent.keyDown(eml, { key: "ArrowRight" });
    expect(document.activeElement).toBe(print);

    // dá a volta
    fireEvent.keyDown(print, { key: "ArrowRight" });
    expect(document.activeElement).toBe(colar);
    fireEvent.keyDown(colar, { key: "ArrowLeft" });
    expect(document.activeElement).toBe(print);
    fireEvent.keyDown(print, { key: "Home" });
    expect(colar.getAttribute("aria-selected")).toBe("true");
    fireEvent.keyDown(colar, { key: "End" });
    expect(print.getAttribute("aria-selected")).toBe("true");
  });

  test("o texto colado continua lá ao voltar para a aba", () => {
    render(<EmailForm />);
    const campo = screen.getByLabelText("Conteúdo do e-mail") as HTMLTextAreaElement;
    fireEvent.change(campo, { target: { value: "texto colado" } });
    abrirAbaEml();
    fireEvent.click(aba(/Colar texto/));
    expect((screen.getByLabelText("Conteúdo do e-mail") as HTMLTextAreaElement).value).toBe("texto colado");
  });
});

describe("aba .eml", () => {
  test("área de envio com label, accept, textos e instrução do Gmail/Outlook", () => {
    render(<EmailForm />);
    abrirAbaEml();
    const input = inputArquivo();
    expect(input.type).toBe("file");
    expect(input.accept).toBe(".eml,message/rfc822");
    expect(screen.getByText("Arquivo .eml · até 5 MB")).toBeDefined();
    expect(screen.getByText(/Gmail.*⋮ › Baixar mensagem.*Outlook.*Salvar como/)).toBeDefined();
    // botão desabilitado até ter texto
    expect(screen.getByRole("button", { name: /Analisar e-mail/ })).toHaveProperty("disabled", true);
  });

  test("lê o arquivo, mostra o resumo e o texto editável, e analisa esse texto", async () => {
    fetchMock.mockImplementation((url: string) =>
      url === "/api/limite"
        ? Promise.resolve(Response.json({ restantes: 5 }))
        : Promise.resolve(
            Response.json({
              veredito: "phishing",
              nota: 90,
              resumo: "É golpe.",
              indicios: [
                { titulo: "Pede dados", explicacao: "Não responda.", gravidade: "critico", trecho: null, origem: "ia" },
                { titulo: "Pressa", explicacao: "Cuidado.", gravidade: "atencao", trecho: null, origem: "ia" },
              ],
            }),
          ),
    );
    render(<EmailForm />);
    abrirAbaEml();
    await enviar(fixture("com-anexo.eml"));

    const campo = (await screen.findByLabelText("Texto lido do arquivo")) as HTMLTextAreaElement;
    expect(campo.value.startsWith("De: Financeiro <cobranca@contas-pendentes.example>\nAssunto: Boleto em atraso")).toBe(true);
    const resumo = screen.getByText(/Arquivo lido:/).parentElement!;
    expect(within(resumo).getByText("Financeiro <cobranca@contas-pendentes.example>")).toBeDefined();
    expect(within(resumo).getByText("Boleto em atraso")).toBeDefined();
    expect(within(resumo).getByText("Links").nextElementSibling!.textContent).toBe("1");
    expect(within(resumo).getByText("Anexos").nextElementSibling!.textContent).toBe("2 (não foram abertos)");
    expect(screen.getByText("Arquivo lido. Confira o texto antes de analisar.")).toBeDefined();

    // a pessoa corrige o texto; o botão usa o texto editado
    fireEvent.change(campo, { target: { value: `${campo.value}\nEditado pela pessoa.` } });
    fireEvent.click(screen.getByRole("button", { name: /Analisar e-mail/ }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/resultado"));

    const chamada = fetchMock.mock.calls.find(([url]) => url === "/api/analisar")!;
    const corpo = JSON.parse((chamada[1] as RequestInit).body as string);
    expect(corpo.texto).toContain("Editado pela pessoa.");
    expect(corpo.texto).toContain("Anexos: boleto-novembro.pdf (application/pdf)");
    // nada do e-mail no storage
    const guardado = JSON.stringify({ ...sessionStorage }) + JSON.stringify({ ...localStorage });
    expect(guardado).not.toContain("contas-pendentes");
    // o arquivo nunca é enviado: só JSON com o texto
    expect(Object.keys(corpo)).toEqual(["texto"]);
  });

  test("e-mail longo mostra o aviso de corte", async () => {
    const bruto = `From: a@b.example\r\nSubject: Longo\r\n\r\n${"palavra ".repeat(2000)}`;
    render(<EmailForm />);
    abrirAbaEml();
    await enviar(new File([bruto], "longo.eml"));
    expect(await screen.findByText(MENSAGENS_EML.longo)).toBeDefined();
    const campo = screen.getByLabelText("Texto lido do arquivo") as HTMLTextAreaElement;
    expect(campo.value.length).toBeLessThanOrEqual(10_000);
  });

  test("'Escolher outro arquivo' volta para a área de envio", async () => {
    render(<EmailForm />);
    abrirAbaEml();
    await enviar(fixture("texto-simples.eml"));
    fireEvent.click(await screen.findByRole("button", { name: "Escolher outro arquivo" }));
    expect(inputArquivo()).toBeDefined();
    expect(screen.queryByLabelText("Texto lido do arquivo")).toBeNull();
  });

  test("arrastar e soltar lê o arquivo", async () => {
    render(<EmailForm />);
    abrirAbaEml();
    const area = screen.getByText("Arraste o arquivo ou clique para escolher").closest("label")!;
    fireEvent.drop(area, { dataTransfer: { files: [fixture("texto-simples.eml")] } });
    expect(await screen.findByLabelText("Texto lido do arquivo")).toBeDefined();
  });
});

describe("mensagens de erro (role=alert, sem conteúdo do arquivo)", () => {
  async function erroDe(arquivo: File) {
    render(<EmailForm />);
    abrirAbaEml();
    await enviar(arquivo);
    return (await screen.findByRole("alert")).textContent;
  }

  test("extensão diferente de .eml", async () => {
    expect(await erroDe(new File(["From: a@b.example\n\nconteudo-x"], "email.txt"))).toBe(MENSAGENS_EML.extensao);
  });

  test("arquivo acima de 5 MB", async () => {
    expect(await erroDe(new File([new Uint8Array(TAMANHO_MAXIMO_EML + 1)], "grande.eml"))).toBe(
      MENSAGENS_EML.tamanho,
    );
  });

  test("arquivo corrompido", async () => {
    const texto = await erroDe(fixture("corrompido.eml"));
    expect(texto).toBe(MENSAGENS_EML.invalido);
    expect(texto).not.toContain("lixo");
  });

  test("arquivo vazio", async () => {
    expect(await erroDe(new File([], "vazio.eml"))).toBe(MENSAGENS_EML.invalido);
  });
});
