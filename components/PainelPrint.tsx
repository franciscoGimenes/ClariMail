"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { AlertIcon, ImageIcon } from "@/components/icons";
import { MENSAGENS_OCR, lerTextoDaImagem, type ProgressoOcr } from "@/lib/ocr";
import { MAX_CARACTERES } from "@/lib/validacao";

type Estado =
  | { fase: "vazio" }
  | { fase: "lendo"; progresso: ProgressoOcr }
  | { fase: "erro"; mensagem: string }
  | { fase: "lido"; miniatura: string };

type Props = {
  texto: string;
  onTexto: (texto: string) => void;
  analisando: boolean;
  /** ids que o campo de texto também deve citar em aria-describedby */
  descricaoExtra: string;
  invalido: boolean;
  contador: (id: string) => ReactNode;
};

/**
 * Aba "Enviar print" (História 8). A imagem fica só em memória: a miniatura
 * usa URL.createObjectURL, revogada ao trocar de imagem, ao cancelar e ao
 * sair da página.
 */
export default function PainelPrint({
  texto,
  onTexto,
  analisando,
  descricaoExtra,
  invalido,
  contador,
}: Props) {
  const [estado, setEstado] = useState<Estado>({ fase: "vazio" });
  const [arrastando, setArrastando] = useState(false);
  const inputId = useId();
  const dicaId = useId();
  const campoId = useId();
  const conferirId = useId();
  const contadorId = useId();
  const refInput = useRef<HTMLInputElement>(null);
  const refControle = useRef<AbortController | null>(null);
  const refMiniatura = useRef<string | null>(null);

  function revogarMiniatura() {
    if (refMiniatura.current) {
      URL.revokeObjectURL(refMiniatura.current);
      refMiniatura.current = null;
    }
  }

  // Ao sair da página (ex.: ir para /resultado), cancela a leitura e libera a imagem.
  useEffect(
    () => () => {
      refControle.current?.abort();
      revogarMiniatura();
    },
    [],
  );

  async function receberImagem(arquivo: File | undefined) {
    if (!arquivo || analisando) return;
    refControle.current?.abort();
    revogarMiniatura();
    onTexto("");

    const controle = new AbortController();
    refControle.current = controle;
    setEstado({ fase: "lendo", progresso: { etapa: "preparando", porcentagem: 0 } });

    const resultado = await lerTextoDaImagem(arquivo, {
      signal: controle.signal,
      onProgresso: (progresso) => {
        if (!controle.signal.aborted) setEstado({ fase: "lendo", progresso });
      },
    });
    if (refControle.current !== controle) return; // outra imagem já foi escolhida
    refControle.current = null;
    if (refInput.current) refInput.current.value = "";

    if (!resultado.ok) {
      setEstado(
        resultado.erro === "cancelado"
          ? { fase: "vazio" }
          : { fase: "erro", mensagem: MENSAGENS_OCR[resultado.erro] },
      );
      return;
    }
    const miniatura = URL.createObjectURL(arquivo);
    refMiniatura.current = miniatura;
    onTexto(resultado.texto.slice(0, MAX_CARACTERES));
    setEstado({ fase: "lido", miniatura });
  }

  function cancelar() {
    refControle.current?.abort();
    refControle.current = null;
    if (refInput.current) refInput.current.value = "";
    setEstado({ fase: "vazio" });
  }

  function escolherOutra() {
    revogarMiniatura();
    onTexto("");
    if (refInput.current) refInput.current.value = "";
    setEstado({ fase: "vazio" });
  }

  const mensagemProgresso =
    estado.fase === "lendo"
      ? estado.progresso.etapa === "lendo"
        ? `Lendo o texto da imagem… ${estado.progresso.porcentagem}%`
        : "Preparando o leitor de imagens…"
      : "";

  return (
    <>
      {estado.fase === "lido" ? (
        <>
          <div className="flex items-start gap-4 rounded-button border border-border bg-bg p-4">
            {/* eslint-disable-next-line @next/next/no-img-element -- blob: local, sem otimização do Next */}
            <img
              src={estado.miniatura}
              alt="Miniatura do print enviado"
              className="h-28 w-20 shrink-0 rounded-sm border border-border bg-surface object-cover object-top"
            />
            <p className="flex items-start gap-2 text-base text-warning-ink">
              <AlertIcon className="mt-0.5 size-5 shrink-0" />
              <span id={conferirId}>{MENSAGENS_OCR.conferir}</span>
            </p>
          </div>

          <label htmlFor={campoId} className="mt-4 block text-lg font-semibold text-ink">
            Texto lido do print
          </label>
          <textarea
            id={campoId}
            name="email-print"
            value={texto}
            onChange={(event) => onTexto(event.target.value.slice(0, MAX_CARACTERES))}
            maxLength={MAX_CARACTERES}
            readOnly={analisando}
            aria-describedby={`${conferirId} ${contadorId} ${descricaoExtra}`}
            aria-invalid={invalido ? true : undefined}
            rows={9}
            spellCheck={false}
            className="mt-3 block min-h-52 w-full resize-y rounded-button border border-border bg-surface px-4 py-3 text-base text-ink focus:border-accent aria-invalid:border-danger"
          />
          {contador(contadorId)}

          <button
            type="button"
            onClick={escolherOutra}
            disabled={analisando}
            className="mt-2 inline-flex min-h-11 items-center rounded-button font-semibold text-accent underline underline-offset-4 hover:text-accent-hover disabled:text-ink-soft"
          >
            Escolher outra imagem
          </button>
        </>
      ) : estado.fase === "lendo" ? (
        <div className="flex min-h-44 flex-col items-center justify-center gap-4 rounded-card border-2 border-dashed border-border bg-surface px-4 py-6 text-center">
          <p className="text-lg font-semibold text-ink" aria-hidden="true">
            {mensagemProgresso}
          </p>
          <div
            className="h-3 w-full max-w-xs overflow-hidden rounded-full bg-border"
            aria-hidden="true"
          >
            <div
              className="h-full bg-accent transition-[width]"
              style={{
                width: `${estado.progresso.etapa === "lendo" ? estado.progresso.porcentagem : 0}%`,
              }}
            />
          </div>
          <button
            type="button"
            onClick={cancelar}
            className="inline-flex h-[52px] items-center justify-center rounded-button border border-accent bg-surface px-6 text-lg font-semibold text-accent hover:bg-bg"
          >
            Cancelar leitura
          </button>
        </div>
      ) : (
        <>
          <label
            htmlFor={inputId}
            onDragOver={(event) => {
              event.preventDefault();
              setArrastando(true);
            }}
            onDragLeave={() => setArrastando(false)}
            onDrop={(event) => {
              event.preventDefault();
              setArrastando(false);
              void receberImagem(event.dataTransfer.files[0]);
            }}
            className={`flex min-h-44 cursor-pointer flex-col items-center justify-center gap-2 rounded-card border-2 border-dashed px-4 py-6 text-center transition-colors has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent ${
              arrastando ? "border-accent bg-bg" : "border-border bg-surface hover:border-accent"
            }`}
          >
            <ImageIcon className="size-8 text-accent" />
            <span className="text-lg font-semibold text-ink">
              Arraste o print ou clique para escolher
            </span>
            <span className="font-mono text-base text-ink-soft">PNG ou JPG · até 5 MB</span>
            {/* Sem "capture": no celular, o seletor oferece a galeria de fotos. */}
            <input
              ref={refInput}
              id={inputId}
              type="file"
              name="arquivo-print"
              accept="image/png,image/jpeg"
              aria-describedby={dicaId}
              disabled={analisando}
              onChange={(event) => void receberImagem(event.target.files?.[0])}
              className="sr-only"
            />
          </label>
          <p id={dicaId} className="mt-2 text-base text-ink-soft">
            No celular, tire um print da tela do e-mail e escolha a imagem na
            galeria. O texto é lido aqui no seu aparelho.
          </p>

          {estado.fase === "erro" ? (
            <p
              role="alert"
              className="mt-3 flex items-start gap-2 rounded-button border border-danger-ink bg-danger-bg px-4 py-3 text-base text-danger-ink"
            >
              <AlertIcon className="mt-0.5 size-5 shrink-0" />
              <span>{estado.mensagem}</span>
            </p>
          ) : null}
        </>
      )}

      {/* Progresso e conclusão anunciados ao leitor de tela. Só dezenas, para não falar demais. */}
      <p role="status" aria-live="polite" className="sr-only">
        {estado.fase === "lendo"
          ? estado.progresso.etapa === "lendo"
            ? `Lendo o texto da imagem… ${Math.floor(estado.progresso.porcentagem / 10) * 10}%`
            : "Preparando o leitor de imagens…"
          : estado.fase === "lido"
            ? "Texto lido. Confira o texto antes de analisar."
            : ""}
      </p>
    </>
  );
}
