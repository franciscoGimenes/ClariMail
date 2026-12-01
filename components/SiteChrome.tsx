import Link from "next/link";
import { ShieldCheckIcon } from "@/components/icons";

type SiteHeaderProps = {
  /** Página atual, para marcar o link do menu com aria-current. */
  paginaAtual?: "dicas";
};

export function SiteHeader({ paginaAtual }: SiteHeaderProps = {}) {
  return (
    <header className="border-b border-border bg-surface">
      {/* flex-wrap: em 360px o link de dicas desce para a linha de baixo em vez de criar rolagem horizontal */}
      <div className="mx-auto flex min-h-16 max-w-6xl flex-wrap items-center justify-between gap-x-4 px-4 py-2 sm:px-6">
        <Link
          href="/"
          className="-mx-2 inline-flex min-h-11 items-center gap-2 rounded-button px-2"
        >
          <ShieldCheckIcon className="size-7 text-accent" />
          <span className="text-xl font-semibold text-ink">ClariMail</span>
        </Link>
        <nav aria-label="Menu principal">
          <Link
            href="/dicas"
            aria-current={paginaAtual === "dicas" ? "page" : undefined}
            className="-mx-2 inline-flex min-h-11 items-center rounded-button px-2 font-semibold text-accent underline-offset-4 hover:text-accent-hover hover:underline aria-[current=page]:underline"
          >
            Dicas contra golpes
          </Link>
        </nav>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-t border-border bg-surface">
      <div className="mx-auto max-w-6xl px-4 py-6 text-ink-soft sm:px-6">
        © 2026 ClariMail
      </div>
    </footer>
  );
}
