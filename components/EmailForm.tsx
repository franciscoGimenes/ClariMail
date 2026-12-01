"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { useRouter } from "next/navigation";
import {
  AlertIcon,
  ArrowRightIcon,
  LockIcon,
  MailIcon,
  UploadIcon,
} from "@/components/icons";
import PainelPrint from "@/components/PainelPrint";
import { MENSAGENS_EML, formatarRemetente, lerArquivoEml, type EmlLido } from "@/lib/eml";
import {
  MENSAGEM_LIMITE_DIARIO,
  textoRestantes,
} from "@/lib/limiteTextos";
import { resultadoSchema } from "@/lib/resultado";
import { guardarAnaliseEmMemoria } from "@/lib/emailMemoria";
import { salvarResultado } from "@/lib/resultadoSessao";
import {
  MAX_CARACTERES,
  MENSAGENS_VALIDACAO,
  validarEntrada,
} from "@/lib/validacao";

const MENSAGEM_FALHA =
  "Não conseguimos analisar agora, tente de novo em instantes.";
const TEMPO_LIMITE_MS = 12_000; // 10 s da análise + folga de rede

const numero = new Intl.NumberFormat("pt-BR");

/*
 * Abas de entrada. Para uma nova forma de envio, acrescente a aba aqui e o
 * painel correspondente no formulário.
 */
const ABAS = [
  { id: "colar", rotulo: "Colar texto" },
  { id: "eml", rotulo: "Enviar arquivo .eml" },
  { id: "print", rotulo: "Enviar print" },
] as const;
type IdAba = (typeof ABAS)[number]["id"];

type EstadoEml =
  | { fase: "vazio" }
  | { fase: "lendo" }
  | { fase: "erro"; mensagem: string }
  | { fase: "lido"; eml: Omit<EmlLido, "texto">; nomeArquivo: string };

export default function EmailForm() {
  const router = useRouter();
  const [aba, setAba] = useState<IdAba>("colar");
  // Texto de cada aba, só em memória (nunca em storage, URL ou log).
  const [textoColado, setTextoColado] = useState("");
  const [textoEml, setTextoEml] = useState("");
  const [textoPrint, setTextoPrint] = useState("");
  const [estadoEml, setEstadoEml] = useState<EstadoEml>({ fase: "vazio" });
  const [arrastando, setArrastando] = useState(false);
  const emailText =
    aba === "eml" ? textoEml : aba === "print" ? textoPrint : textoColado;
  const [analisando, setAnalisando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  // Análises que ainda restam hoje (null = ainda não sabemos).
  const [restantes, setRestantes] = useState<number | null>(null);

  const fieldId = useId();
  const hintId = useId();
  const counterId = useId();
  const avisoId = useId();
  const privacyId = useId();
  const limiteId = useId();
  const abasId = useId();
  const arquivoId = useId();
  const arquivoDicaId = useId();
  const emlFieldId = useId();
  const emlCounterId = useId();
  const refsAbas = useRef<Partial<Record<IdAba, HTMLButtonElement | null>>>({});
  const refArquivo = useRef<HTMLInputElement>(null);

  const temConteudo = emailText.trim().length > 0;
  const esgotado = restantes === 0;

  // Consulta quantas análises ainda restam hoje para esta pessoa.
  useEffect(() => {
    const controle = new AbortController();
    fetch("/api/limite", { signal: controle.signal, cache: "no-store" })
      .then((resposta) => (resposta.ok ? resposta.json() : null))
      .then((dados: unknown) => {
        if (
          dados &&
          typeof dados === "object" &&
          "restantes" in dados &&
          typeof dados.restantes === "number"
        ) {
          setRestantes(dados.restantes);
        }
      })
      .catch(() => {
        // Sem a informação, o formulário segue funcionando normalmente.
      });
    return () => controle.abort();
  }, []);

  function trocarAba(nova: IdAba, focar = false) {
    setAba(nova);
    setAviso(null);
    if (focar) refsAbas.current[nova]?.focus();
  }

  // Setas trocam de aba (com ativação automática); Home/End vão às pontas.
  function teclaNaAba(event: KeyboardEvent<HTMLButtonElement>) {
    const atual = ABAS.findIndex((item) => item.id === aba);
    let proxima: number | null = null;
    if (event.key === "ArrowRight") proxima = (atual + 1) % ABAS.length;
    else if (event.key === "ArrowLeft") proxima = (atual - 1 + ABAS.length) % ABAS.length;
    else if (event.key === "Home") proxima = 0;
    else if (event.key === "End") proxima = ABAS.length - 1;
    if (proxima === null) return;
    event.preventDefault();
    trocarAba(ABAS[proxima].id, true);
  }

  async function receberArquivo(arquivo: File | undefined) {
    if (!arquivo || analisando) return;
    setAviso(null);
    setEstadoEml({ fase: "lendo" });
    const resultado = await lerArquivoEml(arquivo);
    if (!resultado.ok) {
      setTextoEml("");
      setEstadoEml({ fase: "erro", mensagem: MENSAGENS_EML[resultado.erro] });
      return;
    }
    const { texto, ...resumo } = resultado.eml;
    setTextoEml(texto);
    setEstadoEml({ fase: "lido", eml: resumo, nomeArquivo: arquivo.name });
  }

  function escolherOutroArquivo() {
    setTextoEml("");
    setAviso(null);
    setEstadoEml({ fase: "vazio" });
    if (refArquivo.current) refArquivo.current.value = "";
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (analisando || esgotado) return;

    // Valida no navegador primeiro: texto vazio ou curto não chama a IA.
    const entrada = validarEntrada({ texto: emailText });
    if (!entrada.ok) {
      setAviso(entrada.erro);
      return;
    }

    setAviso(null);
    setAnalisando(true);
    try {
      const resposta = await fetch("/api/analisar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ texto: entrada.texto }),
        signal: AbortSignal.timeout(TEMPO_LIMITE_MS),
      });
      const dados: unknown = await resposta.json().catch(() => null);

      // Limite diário esgotado (do site, da pessoa ou do próprio Gemini).
      if (resposta.status === 429) {
        setRestantes(0);
        return;
      }

      if (!resposta.ok) {
        const erro =
          dados && typeof dados === "object" && "erro" in dados
            ? String(dados.erro)
            : MENSAGEM_FALHA;
        setAviso(erro);
        return;
      }

      const resultado = resultadoSchema.safeParse(dados);
      if (!resultado.success) {
        setAviso(MENSAGEM_FALHA);
        return;
      }

      // sessionStorage: só o resultado, sem os trechos (pedaços do e-mail).
      salvarResultado(resultado.data);
      // Texto e trechos ficam só na memória desta aba, para os destaques.
      guardarAnaliseEmMemoria(
        entrada.texto,
        resultado.data.indicios.map((indicio) => indicio.trecho),
      );
      router.push("/resultado");
    } catch {
      setAviso(MENSAGEM_FALHA);
    } finally {
      setAnalisando(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      aria-label="Analisar e-mail"
      aria-busy={analisando}
      noValidate
    >
      <div
        role="tablist"
        aria-label="Como enviar o e-mail"
        className="flex flex-wrap gap-2 border-b border-border"
      >
        {ABAS.map((item) => {
          const ativa = item.id === aba;
          return (
            <button
              key={item.id}
              ref={(elemento) => {
                refsAbas.current[item.id] = elemento;
              }}
              type="button"
              role="tab"
              id={`${abasId}-aba-${item.id}`}
              aria-selected={ativa}
              aria-controls={`${abasId}-painel-${item.id}`}
              tabIndex={ativa ? 0 : -1}
              onClick={() => trocarAba(item.id)}
              onKeyDown={teclaNaAba}
              className={`-mb-px min-h-11 rounded-t-button border-b-[3px] px-3 py-2 text-base font-semibold transition-colors ${
                ativa
                  ? "border-accent text-accent"
                  : "border-transparent text-ink-soft hover:text-ink"
              }`}
            >
              {item.rotulo}
            </button>
          );
        })}
      </div>

      <div
        role="tabpanel"
        id={`${abasId}-painel-colar`}
        aria-labelledby={`${abasId}-aba-colar`}
        hidden={aba !== "colar"}
        className="pt-4"
      >
        <label
          htmlFor={fieldId}
          className="block text-lg font-semibold text-ink"
        >
          Conteúdo do e-mail
        </label>
        <p id={hintId} className="mt-1 text-base text-ink-soft">
          Copie todo o texto do e-mail, incluindo quem enviou, e cole aqui.
        </p>

        <textarea
          id={fieldId}
          name="email"
          value={textoColado}
          onChange={(event) => {
            setTextoColado(event.target.value.slice(0, MAX_CARACTERES));
            if (aviso) setAviso(null);
          }}
          maxLength={MAX_CARACTERES}
          readOnly={analisando}
          aria-describedby={`${hintId} ${counterId}${aviso ? ` ${avisoId}` : ""} ${privacyId}`}
          aria-invalid={aviso && aba === "colar" ? true : undefined}
          rows={7}
          spellCheck={false}
          className="mt-3 block min-h-44 w-full resize-y rounded-button border border-border bg-surface px-4 py-3 text-base text-ink focus:border-accent aria-invalid:border-danger"
        />

        <Contador id={counterId} tamanho={textoColado.length} />
      </div>

      <div
        role="tabpanel"
        id={`${abasId}-painel-eml`}
        aria-labelledby={`${abasId}-aba-eml`}
        hidden={aba !== "eml"}
        className="pt-4"
      >
        {estadoEml.fase === "lido" ? (
          <>
            <div className="rounded-button border border-border bg-bg p-4">
              <p className="flex items-center gap-2 font-semibold text-ink">
                <MailIcon className="size-6 shrink-0 text-accent" />
                Arquivo lido: <span className="break-all">{estadoEml.nomeArquivo}</span>
              </p>
              <dl className="mt-2 grid gap-x-3 gap-y-1 text-base sm:grid-cols-[auto_1fr]">
                <dt className="font-semibold text-ink">Remetente</dt>
                <dd className="break-words text-ink-soft">
                  {estadoEml.eml.remetente
                    ? formatarRemetente(estadoEml.eml.remetente)
                    : "não informado"}
                </dd>
                <dt className="font-semibold text-ink">Assunto</dt>
                <dd className="break-words text-ink-soft">
                  {estadoEml.eml.assunto || "sem assunto"}
                </dd>
                <dt className="font-semibold text-ink">Links</dt>
                <dd className="text-ink-soft">{estadoEml.eml.quantidadeLinks}</dd>
                <dt className="font-semibold text-ink">Anexos</dt>
                <dd className="text-ink-soft">
                  {estadoEml.eml.anexos.length}
                  {estadoEml.eml.anexos.length ? " (não foram abertos)" : ""}
                </dd>
              </dl>
            </div>

            {estadoEml.eml.cortado ? (
              <p className="mt-3 flex items-start gap-2 rounded-button border border-warning-ink bg-warning-bg px-4 py-3 text-base text-warning-ink">
                <AlertIcon className="mt-0.5 size-5 shrink-0" />
                <span>{MENSAGENS_EML.longo}</span>
              </p>
            ) : null}

            <label
              htmlFor={emlFieldId}
              className="mt-4 block text-lg font-semibold text-ink"
            >
              Texto lido do arquivo
            </label>
            <p id={`${emlFieldId}-dica`} className="mt-1 text-base text-ink-soft">
              Confira o texto. Você pode corrigir antes de analisar.
            </p>
            <textarea
              id={emlFieldId}
              name="email-eml"
              value={textoEml}
              onChange={(event) => {
                setTextoEml(event.target.value.slice(0, MAX_CARACTERES));
                if (aviso) setAviso(null);
              }}
              maxLength={MAX_CARACTERES}
              readOnly={analisando}
              aria-describedby={`${emlFieldId}-dica ${emlCounterId}${aviso ? ` ${avisoId}` : ""} ${privacyId}`}
              aria-invalid={aviso && aba === "eml" ? true : undefined}
              rows={9}
              spellCheck={false}
              className="mt-3 block min-h-52 w-full resize-y rounded-button border border-border bg-surface px-4 py-3 text-base text-ink focus:border-accent aria-invalid:border-danger"
            />
            <Contador id={emlCounterId} tamanho={textoEml.length} />

            <button
              type="button"
              onClick={escolherOutroArquivo}
              disabled={analisando}
              className="mt-2 inline-flex min-h-11 items-center rounded-button font-semibold text-accent underline underline-offset-4 hover:text-accent-hover disabled:text-ink-soft"
            >
              Escolher outro arquivo
            </button>
          </>
        ) : (
          <>
            <label
              htmlFor={arquivoId}
              onDragOver={(event) => {
                event.preventDefault();
                setArrastando(true);
              }}
              onDragLeave={() => setArrastando(false)}
              onDrop={(event) => {
                event.preventDefault();
                setArrastando(false);
                void receberArquivo(event.dataTransfer.files[0]);
              }}
              className={`flex min-h-44 cursor-pointer flex-col items-center justify-center gap-2 rounded-card border-2 border-dashed px-4 py-6 text-center transition-colors has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent ${
                arrastando
                  ? "border-accent bg-bg"
                  : "border-border bg-surface hover:border-accent"
              }`}
            >
              <UploadIcon className="size-8 text-accent" />
              <span className="text-lg font-semibold text-ink">
                Arraste o arquivo ou clique para escolher
              </span>
              <span className="font-mono text-base text-ink-soft">
                Arquivo .eml · até 5 MB
              </span>
              <input
                ref={refArquivo}
                id={arquivoId}
                type="file"
                name="arquivo-eml"
                accept=".eml,message/rfc822"
                aria-describedby={arquivoDicaId}
                disabled={analisando}
                onChange={(event) => void receberArquivo(event.target.files?.[0])}
                className="sr-only"
              />
            </label>
            <p id={arquivoDicaId} className="mt-2 text-base text-ink-soft">
              Para baixar o .eml: no Gmail, abra o e-mail e use ⋮ › Baixar
              mensagem; no Outlook, use Arquivo › Salvar como.
            </p>

            {estadoEml.fase === "erro" ? (
              <p
                role="alert"
                className="mt-3 flex items-start gap-2 rounded-button border border-danger-ink bg-danger-bg px-4 py-3 text-base text-danger-ink"
              >
                <AlertIcon className="mt-0.5 size-5 shrink-0" />
                <span>{estadoEml.mensagem}</span>
              </p>
            ) : null}
          </>
        )}

        {/* Anuncia a leitura do arquivo para o leitor de tela. */}
        <p role="status" aria-live="polite" className="sr-only">
          {estadoEml.fase === "lendo"
            ? "Lendo o arquivo…"
            : estadoEml.fase === "lido"
              ? "Arquivo lido. Confira o texto antes de analisar."
              : ""}
        </p>
      </div>

      <div
        role="tabpanel"
        id={`${abasId}-painel-print`}
        aria-labelledby={`${abasId}-aba-print`}
        hidden={aba !== "print"}
        className="pt-4"
      >
        <PainelPrint
          texto={textoPrint}
          onTexto={(novo) => {
            setTextoPrint(novo);
            if (aviso) setAviso(null);
          }}
          analisando={analisando}
          descricaoExtra={`${aviso ? `${avisoId} ` : ""}${privacyId}`}
          invalido={Boolean(aviso) && aba === "print"}
          contador={(id) => <Contador id={id} tamanho={textoPrint.length} />}
        />
      </div>

      {aviso ? (
        <p
          id={avisoId}
          role="alert"
          className="mt-3 flex items-start gap-2 rounded-button bg-warning-bg px-4 py-3 text-base text-warning-ink"
        >
          <AlertIcon className="mt-0.5 size-5 shrink-0" />
          <span>{aviso}</span>
        </p>
      ) : null}

      {restantes !== null && !esgotado ? (
        <p className="mt-3 text-base text-ink-soft">
          {textoRestantes(restantes)}
        </p>
      ) : null}

      {/* Região viva sempre presente, para o leitor de tela anunciar o aviso
          quando ele aparecer. */}
      <div role="status" aria-live="polite" aria-atomic="true">
        {esgotado ? (
          <p
            id={limiteId}
            className="mt-3 flex items-start gap-3 rounded-button border border-warning-ink bg-warning-bg px-4 py-3 text-base text-warning-ink"
          >
            <AlertIcon className="mt-0.5 size-6 shrink-0" />
            <span>{MENSAGEM_LIMITE_DIARIO}</span>
          </p>
        ) : null}
      </div>

      <button
        type="submit"
        disabled={!temConteudo || analisando || esgotado}
        aria-describedby={esgotado ? limiteId : undefined}
        className="mt-4 inline-flex h-[52px] w-full items-center justify-center gap-2 rounded-button bg-accent px-6 text-lg font-semibold text-white transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:bg-border disabled:text-ink-soft"
      >
        {analisando ? (
          <>
            <SpinnerIcon />
            Analisando…
          </>
        ) : (
          <>
            Analisar e-mail
            <ArrowRightIcon className="size-5" />
          </>
        )}
      </button>

      <p
        id={privacyId}
        className="mt-3 flex items-start gap-2 text-base text-ink-soft"
      >
        <LockIcon className="mt-0.5 size-5 shrink-0" />
        <span>
          O ClariMail não guarda o seu e-mail. O arquivo .eml e o print são
          lidos no seu navegador, e só o texto vai para a análise, feita pelo
          Google Gemini. Evite enviar senhas, números de cartão ou documentos.
        </span>
      </p>

      {!temConteudo && !esgotado ? (
        <p className="mt-2 text-base text-ink-soft">
          {aba === "eml"
            ? "Escolha o arquivo .eml para podermos analisar."
            : aba === "print"
              ? "Escolha o print do e-mail para podermos analisar."
              : MENSAGENS_VALIDACAO.vazio}
        </p>
      ) : null}
    </form>
  );
}

function Contador({ id, tamanho }: { id: string; tamanho: number }) {
  const noLimite = tamanho >= MAX_CARACTERES;
  return (
    <p
      id={id}
      className={`mt-2 text-right text-base ${noLimite ? "font-semibold text-danger-ink" : "text-ink-soft"}`}
    >
      {numero.format(tamanho)} de {numero.format(MAX_CARACTERES)} caracteres
      {noLimite ? " (limite atingido)" : ""}
    </p>
  );
}

function SpinnerIcon() {
  return (
    <svg
      className="size-5 animate-spin motion-reduce:animate-none"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.5}
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M12 3a9 9 0 1 0 9 9" />
    </svg>
  );
}
