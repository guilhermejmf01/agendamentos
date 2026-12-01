import { Link } from "react-router-dom";
import { School, ShieldCheck } from "lucide-react";
import type { ReactNode } from "react";

export default function SiteHeader({ right }: { right?: ReactNode }) {
  return (
    <header className="bg-brand text-white" data-testid="site-header">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
        <Link to="/" className="flex items-center gap-3 min-w-0" data-testid="header-home-link">
          <span className="grid place-items-center size-9 rounded-lg bg-white/10 ring-1 ring-white/20">
            <School className="size-5" />
          </span>
          <span className="min-w-0">
            <span className="block font-heading font-bold tracking-tight leading-tight truncate">
              E. M. Maria de Lourdes Pinheiro
            </span>
            <span className="block text-xs text-sky-200 tracking-wide">Agendamento de recursos · Montes Claros/MG</span>
          </span>
        </Link>
        {right ?? (
          <Link
            to="/admin"
            data-testid="header-admin-link"
            className="inline-flex items-center gap-2 rounded-full bg-white/10 hover:bg-white/20 ring-1 ring-white/25 px-4 py-2 text-sm font-medium transition-colors"
          >
            <ShieldCheck className="size-4" />
            <span className="hidden sm:inline">Área do Técnico</span>
          </Link>
        )}
      </div>
    </header>
  );
}
