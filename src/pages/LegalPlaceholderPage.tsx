import React from 'react';
import { ArrowLeft, FileText, TrendingUp } from 'lucide-react';
import { useFinance } from '@/context/FinanceContext';
import { Button, Card } from '@/components/ui/Primitives';

interface LegalPlaceholderPageProps {
  docType: 'privacidade' | 'termos';
}

export const LegalPlaceholderPage: React.FC<LegalPlaceholderPageProps> = ({ docType }) => {
  const { navigate, user } = useFinance();
  const title = docType === 'privacidade' ? 'Política de Privacidade' : 'Termos de Uso';

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-12 dark:bg-[#090e1a]">
      <div className="mx-auto max-w-2xl space-y-6">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => navigate(user ? '/sobre' : '/')}
            className="inline-flex cursor-pointer items-center gap-2 text-sm font-semibold text-slate-600 hover:text-blue-600 dark:text-slate-300 dark:hover:text-blue-400"
          >
            <ArrowLeft className="h-4 w-4" />
            Voltar para a página inicial
          </button>

          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-emerald-500 to-blue-600 text-white">
              <TrendingUp className="h-4 w-4" />
            </div>
            <span className="font-display font-bold text-slate-900 dark:text-white">
              FinanSmart
            </span>
          </div>
        </div>

        <Card padding="lg" className="space-y-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400">
            <FileText className="h-6 w-6" />
          </div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            {title}
          </h1>
          <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 text-sm leading-relaxed text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
            <strong>Página reservada para publicação:</strong> este documento jurídico ainda precisa
            ser redigido e revisado conforme a legislação aplicável (incluindo LGPD) antes da
            disponibilização pública do FinanSmart. Nenhum texto jurídico fictício é exibido aqui.
          </div>

          <div className="flex flex-wrap gap-3 pt-2">
            <Button variant="outline" onClick={() => navigate(user ? '/sobre' : '/')}>
              Voltar à Landing Page
            </Button>
            <Button onClick={() => navigate(user ? '/dashboard' : '/login')}>
              {user ? 'Ir para meu Dashboard' : 'Acessar FinanSmart'}
            </Button>
          </div>
        </Card>
      </div>
    </div>
  );
};
