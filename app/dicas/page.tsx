import type { Metadata } from "next";
import Link from "next/link";
import {
  AlertIcon,
  ArrowRightIcon,
  CheckIcon,
  LifeBuoyIcon,
  MailIcon,
} from "@/components/icons";
import { SiteFooter, SiteHeader } from "@/components/SiteChrome";
import { DICAS_GOLPES, PASSOS_CAIU_EM_GOLPE } from "@/lib/dicas";

export const metadata: Metadata = {
  title: "Dicas contra golpes | ClariMail",
  description:
    "Conheça os golpes mais comuns por e-mail, veja exemplos e aprenda a se proteger.",
};

export default function DicasPage() {
  return (
    <>
      <SiteHeader paginaAtual="dicas" />

      <main className="flex-1">
        <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:py-12">
          <p className="font-mono text-base font-medium uppercase tracking-wide text-accent">
            Aprenda a reconhecer
          </p>
          <h1 className="mt-3 text-4xl leading-tight font-semibold text-ink sm:text-5xl">
            Dicas contra golpes
          </h1>
          <p className="mt-4 text-xl text-ink-soft">
            Estes são golpes comuns que chegam por e-mail. Veja como cada um
            costuma aparecer, os sinais que denunciam a mentira e o que fazer
            para se proteger.
          </p>

          <ul className="mt-10 space-y-8">
            {DICAS_GOLPES.map((dica) => {
              const tituloId = `golpe-${dica.id}`;
              return (
                <li key={dica.id}>
                  <article
                    id={dica.id}
                    aria-labelledby={tituloId}
                    className="scroll-mt-6 rounded-card border border-border bg-surface p-5 sm:p-6"
                  >
                    <h2
                      id={tituloId}
                      className="text-2xl font-semibold text-ink sm:text-3xl"
                    >
                      {dica.titulo}
                    </h2>

                    <h3 className="mt-5 flex items-center gap-2 text-xl font-semibold text-ink">
                      <MailIcon className="size-6 shrink-0 text-accent" />
                      Como ele chega
                    </h3>
                    <p className="mt-2 text-ink-soft">{dica.comoChega}</p>

                    {/* Cor de atenção sempre junto com o rótulo e o ícone */}
                    <div className="mt-5 rounded-button border border-warning-ink bg-warning-bg px-4 py-3 text-warning-ink">
                      <p className="flex items-center gap-2 font-semibold">
                        <AlertIcon className="size-6 shrink-0" />
                        Exemplo de frase deste golpe
                      </p>
                      <blockquote className="mt-1 break-words">
                        “{dica.exemplo}”
                      </blockquote>
                    </div>

                    <h3 className="mt-5 flex items-center gap-2 text-xl font-semibold text-ink">
                      <AlertIcon className="size-6 shrink-0 text-warning-ink" />
                      Sinais de alerta
                    </h3>
                    <ul className="mt-2 space-y-2">
                      {dica.sinais.map((sinal) => (
                        <li key={sinal} className="flex items-start gap-3">
                          <span
                            aria-hidden="true"
                            className="mt-2.5 size-2 shrink-0 rounded-full bg-warning-ink"
                          />
                          <span>{sinal}</span>
                        </li>
                      ))}
                    </ul>

                    <h3 className="mt-5 flex items-center gap-2 text-xl font-semibold text-ink">
                      <CheckIcon className="size-6 shrink-0 text-safe-ink" />
                      Como se proteger
                    </h3>
                    <ul className="mt-2 space-y-2">
                      {dica.comoSeProteger.map((item) => (
                        <li key={item} className="flex items-start gap-3">
                          <span
                            aria-hidden="true"
                            className="mt-2.5 size-2 shrink-0 rounded-full bg-safe-ink"
                          />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>

                    <Link
                      href="/#analisar"
                      aria-describedby={tituloId}
                      className="mt-6 inline-flex min-h-[52px] w-full items-center justify-center gap-2 rounded-button border border-accent bg-surface px-6 py-2 text-center text-lg font-semibold text-accent transition-colors hover:bg-bg sm:w-auto"
                    >
                      Analisar um e-mail parecido
                      <ArrowRightIcon className="size-5 shrink-0" />
                    </Link>
                  </article>
                </li>
              );
            })}
          </ul>

          <section
            aria-labelledby="caiu-em-golpe"
            className="mt-12 rounded-card border border-border bg-surface p-5 sm:p-6"
          >
            <h2
              id="caiu-em-golpe"
              className="flex items-center gap-3 text-2xl font-semibold text-ink sm:text-3xl"
            >
              <LifeBuoyIcon className="size-8 shrink-0 text-accent" />
              Caiu em um golpe?
            </h2>
            <p className="mt-3 text-ink-soft">
              Acontece com muita gente, e não é motivo de vergonha. Quanto
              antes você agir, maior a chance de evitar prejuízo.
            </p>
            <ol className="mt-5 space-y-4">
              {PASSOS_CAIU_EM_GOLPE.map((passo, indice) => (
                <li key={passo} className="flex items-start gap-4">
                  <span
                    aria-hidden="true"
                    className="flex size-9 shrink-0 items-center justify-center rounded-full bg-accent font-mono font-medium text-white"
                  >
                    {indice + 1}
                  </span>
                  <span className="pt-1">{passo}</span>
                </li>
              ))}
            </ol>
          </section>
        </div>
      </main>

      <SiteFooter />
    </>
  );
}
