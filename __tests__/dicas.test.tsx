import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, test, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import DicasPage from "../app/dicas/page";
import Home from "../app/page";
import { DICAS_GOLPES, PASSOS_CAIU_EM_GOLPE } from "../lib/dicas";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

afterEach(cleanup);

describe("conteúdo de lib/dicas.ts", () => {
  test("tem os 6 golpes pedidos, com todos os campos no tamanho combinado", () => {
    expect(DICAS_GOLPES.map((dica) => dica.titulo)).toEqual([
      "Falsa central do banco",
      "Falsa entrega com taxa",
      "Prêmio ou sorteio que você não pediu",
      "Cobrança ou boleto falso",
      "Conta suspensa em serviço de assinatura",
      "Falso órgão público",
    ]);
    for (const dica of DICAS_GOLPES) {
      expect(dica.comoChega.trim()).not.toBe("");
      // 1 a 2 frases
      const frases = dica.comoChega.split(/[.!?](?:\s|$)/).filter((f) => f.trim());
      expect(frases.length).toBeGreaterThanOrEqual(1);
      expect(frases.length).toBeLessThanOrEqual(2);
      expect(dica.exemplo.trim()).not.toBe("");
      expect(dica.sinais.length).toBeGreaterThanOrEqual(2);
      expect(dica.sinais.length).toBeLessThanOrEqual(3);
      expect(dica.comoSeProteger.length).toBeGreaterThanOrEqual(2);
      expect(dica.comoSeProteger.length).toBeLessThanOrEqual(3);
    }
    expect(new Set(DICAS_GOLPES.map((dica) => dica.id)).size).toBe(6);
  });

  test("lib/dicas.ts não tem links externos", () => {
    const fonte = readFileSync(join(__dirname, "..", "lib", "dicas.ts"), "utf8");
    expect(fonte.toLowerCase()).not.toContain("http");
    expect(fonte.toLowerCase()).not.toContain("www.");
  });

  test("não usa jargão técnico proibido no PROMPT_SISTEMA", () => {
    const texto = JSON.stringify({ DICAS_GOLPES, PASSOS_CAIU_EM_GOLPE }).toLowerCase();
    for (const termo of ["phishing", "domínio", "url", "spoofing", "malware", "engenharia social"]) {
      expect(texto).not.toContain(termo);
    }
  });
});

describe("página /dicas", () => {
  test("tem um h1 e um h2 por golpe, mais o bloco Caiu em um golpe?", () => {
    render(<DicasPage />);
    expect(screen.getAllByRole("heading", { level: 1 }).map((h) => h.textContent))
      .toEqual(["Dicas contra golpes"]);
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent))
      .toEqual([...DICAS_GOLPES.map((dica) => dica.titulo), "Caiu em um golpe?"]);
  });

  test("renderiza os 6 golpes com todos os campos", () => {
    render(<DicasPage />);
    for (const dica of DICAS_GOLPES) {
      const card = screen.getByRole("article", { name: dica.titulo });
      const doCard = within(card);
      expect(doCard.getByRole("heading", { level: 3, name: "Como ele chega" })).toBeDefined();
      expect(doCard.getByText(dica.comoChega)).toBeDefined();
      expect(doCard.getByText(/Exemplo de frase deste golpe/)).toBeDefined();
      expect(card.querySelector("blockquote")!.textContent).toContain(dica.exemplo);

      const listaSinais = doCard
        .getByRole("heading", { level: 3, name: "Sinais de alerta" })
        .nextElementSibling!;
      expect(listaSinais.tagName).toBe("UL");
      expect(within(listaSinais as HTMLElement).getAllByRole("listitem").map((li) => li.textContent))
        .toEqual(dica.sinais);

      const listaProtecao = doCard
        .getByRole("heading", { level: 3, name: "Como se proteger" })
        .nextElementSibling!;
      expect(listaProtecao.tagName).toBe("UL");
      expect(within(listaProtecao as HTMLElement).getAllByRole("listitem").map((li) => li.textContent))
        .toEqual(dica.comoSeProteger);

      const botao = doCard.getByRole("link", { name: /Analisar um e-mail parecido/ });
      expect(botao.getAttribute("href")).toBe("/#analisar");
    }
  });

  test("mostra os passos de Caiu em um golpe? numa lista", () => {
    render(<DicasPage />);
    const secao = screen.getByRole("region", { name: "Caiu em um golpe?" });
    // o número do passo é decorativo (aria-hidden); o <ol> já dá a ordem
    const passos = within(secao).getAllByRole("listitem").map((li) => li.lastElementChild!.textContent);
    expect(passos).toEqual(PASSOS_CAIU_EM_GOLPE);
    const texto = passos.join(" ");
    expect(texto).toMatch(/banco/);
    expect(texto).toMatch(/senha/);
    expect(texto).toMatch(/boletim de ocorrência/);
  });

  test("marca o link do header como página atual", () => {
    render(<DicasPage />);
    const link = within(screen.getByRole("banner")).getByRole("link", { name: "Dicas contra golpes" });
    expect(link.getAttribute("aria-current")).toBe("page");
  });
});

describe("acesso a partir da página inicial", () => {
  test("o header tem o link Dicas contra golpes", () => {
    render(<Home />);
    const link = within(screen.getByRole("banner")).getByRole("link", { name: "Dicas contra golpes" });
    expect(link.getAttribute("href")).toBe("/dicas");
    expect(link.getAttribute("aria-current")).toBeNull();
  });

  test("abaixo de Como funciona há a prévia de 3 golpes e o botão Ver todas as dicas", () => {
    render(<Home />);
    const comoFunciona = screen.getByRole("heading", { level: 2, name: "Como funciona" });
    const titulo = screen.getByRole("heading", { level: 2, name: "Dicas contra golpes" });
    // DOCUMENT_POSITION_FOLLOWING = 4
    expect(comoFunciona.compareDocumentPosition(titulo) & 4).toBeTruthy();

    const secao = screen.getByRole("region", { name: "Dicas contra golpes" });
    expect(within(secao).getAllByRole("heading", { level: 3 }).map((h) => h.textContent))
      .toEqual(DICAS_GOLPES.slice(0, 3).map((dica) => dica.titulo));
    const botao = within(secao).getByRole("link", { name: "Ver todas as dicas" });
    expect(botao.getAttribute("href")).toBe("/dicas");
  });

  test("o formulário tem a âncora usada pelo botão das dicas", () => {
    const { container } = render(<Home />);
    const destino = container.querySelector("#analisar")!;
    expect(destino).not.toBeNull();
    expect(within(destino as HTMLElement).getByLabelText("Conteúdo do e-mail")).toBeDefined();
  });
});
