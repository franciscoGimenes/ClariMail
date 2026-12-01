// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test, vi } from "vitest";
import {
  MENSAGENS_EML,
  TAMANHO_MAXIMO_EML,
  conferirArquivo,
  htmlParaTexto,
  lerArquivoEml,
  lerEml,
  montarTexto,
} from "@/lib/eml";
import { analisarLinks, extrairRemetente } from "@/lib/links";
import { MAX_CARACTERES } from "@/lib/validacao";

const PASTA = join(__dirname, "..", "tests", "fixtures", "eml");
const fixture = (nome: string) => new Uint8Array(readFileSync(join(PASTA, nome)));

async function lerOk(nome: string) {
  const resultado = await lerEml(fixture(nome));
  if (!resultado.ok) throw new Error(`falhou: ${resultado.erro}`);
  return resultado.eml;
}

describe("extração", () => {
  test("texto simples: remetente, assunto (decodificado), data e corpo", async () => {
    const eml = await lerOk("texto-simples.eml");
    expect(eml.remetente).toEqual({ nome: "Seu Banco", endereco: "avisos@seubanco-atendimento.example" });
    expect(eml.assunto).toBe("Sua conta será bloqueada hoje");
    expect(eml.quantidadeLinks).toBe(1);
    expect(eml.anexos).toEqual([]);
    expect(eml.cortado).toBe(false);

    const linhas = eml.texto.split("\n");
    expect(linhas[0]).toBe("De: Seu Banco <avisos@seubanco-atendimento.example>");
    expect(linhas[1]).toBe("Assunto: Sua conta será bloqueada hoje");
    expect(linhas[2]).toBe("Data: 10/11/2026, 14:30");
    expect(linhas[3]).toBe("");
    expect(linhas[4]).toBe("Prezado cliente,");
    expect(eml.texto).toContain("compra suspeita no seu cartão. Para cancelar, confirme seus dados");
  });

  test("o formato De:/Assunto: é entendido por lib/links.ts", async () => {
    const eml = await lerOk("texto-simples.eml");
    expect(extrairRemetente(eml.texto)).toBe("seubanco-atendimento.example");
  });

  test("só HTML: link disfarçado vira 'texto (endereço real)' e nada é executado", async () => {
    const eml = await lerOk("so-html-link-disfarcado.eml");
    expect(eml.texto).toContain(
      "https://www.transportadora.com.br/rastreio (http://192.168.10.5/pagar-taxa)",
    );
    expect(eml.texto).toContain("Encomenda retida");
    expect(eml.texto).toContain("- Prazo: 24 horas");
    // script, style e title não entram no texto
    expect(eml.texto).not.toMatch(/executou|color: red|Aviso/);
    expect((window as unknown as { executou?: boolean }).executou).toBeUndefined();
    // mailto: fica só o texto
    expect(eml.texto).toContain("Fale conosco");
    expect(eml.texto).not.toContain("mailto:");
    expect(eml.quantidadeLinks).toBe(2);

    // a análise de links enxerga o destino verdadeiro (número IP)
    const analise = analisarLinks(eml.texto);
    expect(analise.links.map((l) => l.host)).toContain("192.168.10.5");
  });

  test("com anexo: prefere text/plain e só lista nome e tipo dos anexos", async () => {
    const eml = await lerOk("com-anexo.eml");
    expect(eml.texto).toContain("Segunda via: https://contas-pendentes.example/segunda-via");
    expect(eml.texto).not.toContain("<p>");
    expect(eml.anexos).toEqual([
      { nome: "boleto-novembro.pdf", tipo: "application/pdf" },
      { nome: "leia-me.txt", tipo: "text/plain" },
    ]);
    expect(eml.texto.endsWith(
      "Anexos: boleto-novembro.pdf (application/pdf), leia-me.txt (text/plain)",
    )).toBe(true);
    // o conteúdo dos anexos nunca entra no texto
    expect(eml.texto).not.toContain("CONTEUDO-SECRETO-DO-ANEXO");
    expect(eml.texto).not.toContain("JVBERi0");
  });

  test("arquivo corrompido é recusado", async () => {
    expect(await lerEml(fixture("corrompido.eml"))).toEqual({ ok: false, erro: "invalido" });
  });

  test("texto sem cabeçalho de e-mail é recusado", async () => {
    expect(await lerEml("isto não é um e-mail\n\nsó umas linhas soltas")).toEqual({
      ok: false,
      erro: "invalido",
    });
  });

  test("htmlParaTexto não repete o endereço quando o texto do link é igual a ele", () => {
    expect(htmlParaTexto('<a href="https://site.example/a">https://site.example/a</a>'))
      .toBe("https://site.example/a");
    expect(htmlParaTexto('<a href="https://site.example/a"></a>')).toBe("https://site.example/a");
  });
});

describe("corte em 10.000 caracteres", () => {
  test("e-mail longo: corta só o corpo, mantém cabeçalho e anexos", async () => {
    const corpo = "palavra ".repeat(3000); // 24.000 caracteres
    const bruto = [
      "From: Loja <loja@loja.example>",
      "Subject: Muito longo",
      "MIME-Version: 1.0",
      'Content-Type: multipart/mixed; boundary="B"',
      "",
      "--B",
      "Content-Type: text/plain; charset=UTF-8",
      "",
      corpo,
      "--B",
      'Content-Type: application/pdf; name="a.pdf"',
      'Content-Disposition: attachment; filename="a.pdf"',
      "Content-Transfer-Encoding: base64",
      "",
      "JVBERi0=",
      "--B--",
    ].join("\r\n");
    const resultado = await lerEml(bruto);
    if (!resultado.ok) throw new Error(resultado.erro);
    const { texto, cortado } = resultado.eml;
    expect(cortado).toBe(true);
    expect(texto.length).toBeLessThanOrEqual(MAX_CARACTERES);
    expect(texto.length).toBeGreaterThan(MAX_CARACTERES - 50);
    expect(texto.startsWith("De: Loja <loja@loja.example>\nAssunto: Muito longo\n\n")).toBe(true);
    expect(texto.endsWith("[…]\n\nAnexos: a.pdf (application/pdf)")).toBe(true);
    expect(MENSAGENS_EML.longo).toBe("O e-mail é longo; analisaremos só o começo dele.");
  });

  test("montarTexto não corta o que cabe", () => {
    const partes = {
      remetente: { nome: "", endereco: "a@b.example" },
      assunto: "Oi",
      data: "",
      corpo: "Corpo curto",
      anexos: [],
    };
    expect(montarTexto(partes)).toEqual({
      texto: "De: a@b.example\nAssunto: Oi\n\nCorpo curto",
      cortado: false,
    });
  });
});

describe("conferência do arquivo", () => {
  const arquivo = (nome: string, conteudo: BlobPart[] = ["x"]) => new File(conteudo, nome);

  test("extensão diferente de .eml", async () => {
    expect(conferirArquivo({ name: "email.txt", size: 10 })).toBe("extensao");
    expect(conferirArquivo({ name: "email.eml.pdf", size: 10 })).toBe("extensao");
    expect(conferirArquivo({ name: "EMAIL.EML", size: 10 })).toBeNull();
    expect(await lerArquivoEml(arquivo("foto.png"))).toEqual({ ok: false, erro: "extensao" });
  });

  test("acima de 5 MB não é lido", async () => {
    expect(conferirArquivo({ name: "a.eml", size: TAMANHO_MAXIMO_EML })).toBeNull();
    expect(conferirArquivo({ name: "a.eml", size: TAMANHO_MAXIMO_EML + 1 })).toBe("tamanho");
    const grande = arquivo("a.eml", [new Uint8Array(TAMANHO_MAXIMO_EML + 1)]);
    const espiao = vi.spyOn(grande, "arrayBuffer");
    expect(await lerArquivoEml(grande)).toEqual({ ok: false, erro: "tamanho" });
    expect(espiao).not.toHaveBeenCalled();
  });

  test("arquivo vazio", async () => {
    expect(await lerArquivoEml(arquivo("vazio.eml", []))).toEqual({ ok: false, erro: "invalido" });
  });

  test("as mensagens de erro são fixas e não citam o arquivo", () => {
    for (const mensagem of Object.values(MENSAGENS_EML)) {
      expect(mensagem).not.toMatch(/\$\{|seubanco|boleto/);
    }
  });
});
