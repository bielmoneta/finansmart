import React, { useState } from 'react';
import {
  TrendingUp,
  ArrowRight,
  LayoutDashboard,
  ArrowLeftRight,
  PieChart,
  Sparkles,
  Target,
  ShieldCheck,
  CreditCard,
  Calculator,
  BarChart3,
  Bot,
  CheckCircle2,
  Sun,
  Moon,
  Menu,
  X,
  Lock,
  Layers,
  Eye,
  Compass,
  Wallet,
  GraduationCap,
  Briefcase,
  RefreshCw,
  Compass as JourneyIcon,
  UserCheck,
  HeartHandshake,
  LineChart,
} from 'lucide-react';
import { useFinance } from '@/context/FinanceContext';
import { Button } from '@/components/ui/Primitives';

const NAV_LINKS = [
  { href: '#conheca', label: 'Conheça' },
  { href: '#como-funciona', label: 'Como funciona' },
  { href: '#funcionalidades', label: 'Funcionalidades' },
  { href: '#para-quem', label: 'Para quem é' },
  { href: '#diferenciais', label: 'Diferenciais' },
];

const ABOUT_POINTS = [
  'Entender para onde o dinheiro está indo.',
  'Organizar receitas e despesas.',
  'Controlar os gastos mensais.',
  'Identificar oportunidades de economia.',
  'Criar metas financeiras.',
  'Construir uma reserva de emergência.',
  'Acompanhar investimentos.',
  'Desenvolver hábitos financeiros melhores.',
];

const HOW_IT_WORKS = [
  {
    step: '01',
    icon: Wallet,
    title: 'Organize suas finanças',
    desc: 'Cadastre suas receitas, despesas e compromissos financeiros para entender sua situação atual.',
  },
  {
    step: '02',
    icon: BarChart3,
    title: 'Analise seus gastos',
    desc: 'Visualize gráficos, relatórios e análises para descobrir onde está gastando mais.',
  },
  {
    step: '03',
    icon: Sparkles,
    title: 'Economize e planeje',
    desc: 'Receba sugestões para reduzir despesas, estabeleça orçamentos e defina objetivos financeiros.',
  },
  {
    step: '04',
    icon: TrendingUp,
    title: 'Acompanhe sua evolução',
    desc: 'Monitore suas economias, investimentos e evolução patrimonial ao longo do tempo.',
  },
];

const FEATURES = [
  {
    icon: LayoutDashboard,
    title: 'Dashboard financeiro',
    desc: 'Visão geral da sua situação financeira com indicadores calculados a partir dos seus registros reais.',
  },
  {
    icon: ArrowLeftRight,
    title: 'Receitas e despesas',
    desc: 'Controle completo das movimentações com categorias, recorrências, filtros e importação/exportação CSV.',
  },
  {
    icon: PieChart,
    title: 'Planejamento mensal',
    desc: 'Estabeleça limites gerais e por categoria com alertas automáticos ao se aproximar do teto.',
  },
  {
    icon: Sparkles,
    title: 'Economize Mais',
    desc: 'Encontre oportunidades práticas para reduzir despesas com base no seu histórico real.',
  },
  {
    icon: Target,
    title: 'Metas financeiras',
    desc: 'Planeje e acompanhe seus objetivos com prazos, aportes e simulador de cenários mensais.',
  },
  {
    icon: ShieldCheck,
    title: 'Reserva de emergência',
    desc: 'Descubra quanto precisa guardar para 3 a 12 meses de despesas essenciais com segurança.',
  },
  {
    icon: LineChart,
    title: 'Investimentos',
    desc: 'Acompanhe sua carteira por classe de ativo, aportes, rendimentos e evolução patrimonial.',
  },
  {
    icon: CreditCard,
    title: 'Cartões de crédito',
    desc: 'Organize limites, faturas e compras parceladas nos meses certos, sem duplicidade.',
  },
  {
    icon: Calculator,
    title: 'Simuladores',
    desc: 'Faça projeções de economia, juros compostos e comparativos de compra à vista ou parcelada.',
  },
  {
    icon: BarChart3,
    title: 'Relatórios',
    desc: 'Acompanhe sua evolução mensal e anual por categoria com exportação em PDF e CSV.',
  },
  {
    icon: Bot,
    title: 'Assistente financeiro',
    desc: 'Obtenha orientações objetivas e contextualizadas com base exclusivamente nos seus dados.',
  },
];

const AUDIENCE_PROFILES = [
  {
    icon: GraduationCap,
    text: 'Estudantes que desejam aprender a administrar seu dinheiro.',
  },
  {
    icon: JourneyIcon,
    text: 'Jovens que estão começando sua vida financeira.',
  },
  {
    icon: Briefcase,
    text: 'Profissionais que desejam organizar sua renda mensal.',
  },
  {
    icon: RefreshCw,
    text: 'Pessoas que querem sair do descontrole financeiro.',
  },
  {
    icon: Target,
    text: 'Pessoas que desejam economizar para realizar objetivos.',
  },
  {
    icon: TrendingUp,
    text: 'Investidores que querem acompanhar seu patrimônio.',
  },
  {
    icon: HeartHandshake,
    text: 'Qualquer pessoa que queira desenvolver uma relação melhor com o dinheiro.',
  },
];

const WHY_FINANSMART = [
  {
    icon: Layers,
    title: 'Todas as informações em um único lugar',
    desc: 'Centralize contas, orçamentos, cartões, metas, reserva e carteira sem depender de várias planilhas.',
  },
  {
    icon: Eye,
    title: 'Visualização clara das receitas e despesas',
    desc: 'Saiba exatamente quanto entrou, quanto saiu e o que ficou disponível em cada mês.',
  },
  {
    icon: Sparkles,
    title: 'Análises para identificar oportunidades de economia',
    desc: 'Detecte gastos recorrentes, assinaturas e aumentos por categoria a partir do seu uso real.',
  },
  {
    icon: Compass,
    title: 'Planejamento de objetivos financeiros',
    desc: 'Transforme planos de curto, médio e longo prazo em metas mensais fáceis de acompanhar.',
  },
  {
    icon: TrendingUp,
    title: 'Acompanhamento da evolução patrimonial',
    desc: 'Visualize o crescimento do seu patrimônio consolidado ao longo do tempo com precisão em centavos.',
  },
  {
    icon: UserCheck,
    title: 'Interface intuitiva e responsiva',
    desc: 'Experiência limpa e acessível em computador, tablet ou celular, com tema claro e escuro.',
  },
  {
    icon: Lock,
    title: 'Privacidade e isolamento dos dados de cada usuário',
    desc: 'Cada conta começa zerada e acessa exclusivamente seus próprios registros financeiros.',
  },
];

export const LandingPage: React.FC = () => {
  const { user, navigate, theme, toggleTheme } = useFinance();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const scrollToSection = (href: string) => {
    setMobileMenuOpen(false);
    const id = href.replace('#', '');
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div className="min-h-screen bg-white text-slate-900 dark:bg-[#090e1a] dark:text-slate-100">
      {/* Header / Navbar */}
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/90 backdrop-blur-md dark:border-slate-800/80 dark:bg-[#090e1a]/90">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="flex cursor-pointer items-center gap-2.5 text-left"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-blue-600 text-white shadow-sm">
              <TrendingUp className="h-5 w-5" />
            </div>
            <span className="font-display text-xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              FinanSmart
            </span>
          </button>

          <nav className="hidden items-center gap-6 lg:flex" aria-label="Navegação da página inicial">
            {NAV_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={(e) => {
                  e.preventDefault();
                  scrollToSection(link.href);
                }}
                className="text-sm font-medium whitespace-nowrap text-slate-600 transition-colors hover:text-blue-600 dark:text-slate-300 dark:hover:text-blue-400"
              >
                {link.label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Ativar tema claro' : 'Ativar tema escuro'}
              className="cursor-pointer rounded-xl border border-slate-200 bg-white p-2 text-slate-600 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-amber-400 dark:hover:bg-slate-800"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <div className="hidden items-center gap-2 sm:flex">
              {user ? (
                <Button size="sm" onClick={() => navigate('/dashboard')}>
                  Acessar FinanSmart
                  <ArrowRight className="h-4 w-4" />
                </Button>
              ) : (
                <>
                  <Button variant="ghost" size="sm" onClick={() => navigate('/login')}>
                    Já tenho uma conta
                  </Button>
                  <Button size="sm" onClick={() => navigate('/cadastro')}>
                    Começar gratuitamente
                  </Button>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Abrir menu"
              className="rounded-xl p-2 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 lg:hidden"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {/* Menu Mobile */}
        {mobileMenuOpen && (
          <div className="border-t border-slate-200 bg-white px-4 py-4 dark:border-slate-800 dark:bg-slate-900 lg:hidden">
            <div className="flex flex-col space-y-2">
              {NAV_LINKS.map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  onClick={(e) => {
                    e.preventDefault();
                    scrollToSection(link.href);
                  }}
                  className="rounded-xl px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  {link.label}
                </a>
              ))}
              <div className="mt-2 flex flex-col gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                {user ? (
                  <Button onClick={() => navigate('/dashboard')}>Acessar FinanSmart</Button>
                ) : (
                  <>
                    <Button variant="outline" onClick={() => navigate('/login')}>
                      Já tenho uma conta
                    </Button>
                    <Button onClick={() => navigate('/cadastro')}>Começar gratuitamente</Button>
                  </>
                )}
              </div>
            </div>
          </div>
        )}
      </header>

      {/* 2.1. Hero Section */}
      <section className="relative overflow-hidden border-b border-slate-200/70 bg-gradient-to-b from-slate-50 via-white to-white py-16 dark:border-slate-800/70 dark:from-slate-900/70 dark:via-[#090e1a] dark:to-[#090e1a] sm:py-24">
        <div className="pointer-events-none absolute -top-24 right-0 h-96 w-96 rounded-full bg-blue-500/10 blur-3xl dark:bg-blue-600/15" />
        <div className="pointer-events-none absolute bottom-0 left-0 h-80 w-80 rounded-full bg-emerald-500/10 blur-3xl dark:bg-emerald-500/10" />

        <div className="relative mx-auto grid max-w-7xl grid-cols-1 items-center gap-12 px-4 sm:px-6 lg:grid-cols-12 lg:px-8">
          <div className="space-y-6 lg:col-span-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-blue-200 bg-blue-50/80 px-3.5 py-1 text-xs font-semibold text-blue-700 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-300">
              <Sparkles className="h-3.5 w-3.5" />
              Gestão Financeira Pessoal Inteligente
            </div>

            <h1 className="font-display text-4xl leading-[1.12] font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-5xl">
              Assuma o controle do seu dinheiro. Construa o futuro que você deseja.
            </h1>

            <p className="max-w-xl text-base leading-relaxed text-slate-600 dark:text-slate-300 sm:text-lg">
              Organize suas finanças, descubra oportunidades de economia, acompanhe seus
              investimentos e alcance seus objetivos financeiros em um só lugar.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              {user ? (
                <>
                  <Button size="lg" onClick={() => navigate('/dashboard')}>
                    Acessar meu Dashboard
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                  <Button
                    size="lg"
                    variant="outline"
                    onClick={() => scrollToSection('#funcionalidades')}
                  >
                    Ver funcionalidades
                  </Button>
                </>
              ) : (
                <>
                  <Button size="lg" onClick={() => navigate('/cadastro')}>
                    Começar gratuitamente
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                  <Button size="lg" variant="outline" onClick={() => navigate('/login')}>
                    Já tenho uma conta
                  </Button>
                </>
              )}
            </div>

            <p className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <ShieldCheck className="h-4 w-4 text-emerald-500" />
              Contas novas começam zeradas e privadas — somente com os seus dados reais.
            </p>
          </div>

          {/* Composição Visual Ilustrativa (claramente rotulada como demonstração visual) */}
          <div className="lg:col-span-6">
            <div className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-xl shadow-slate-900/5 dark:border-slate-800 dark:bg-slate-900/90">
              <div className="mb-4 flex items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Visão do Painel FinanSmart
                  </span>
                </div>
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-medium text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                  Ilustração visual da interface
                </span>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-2xl border border-emerald-200/70 bg-emerald-50/50 p-3.5 dark:border-emerald-900/40 dark:bg-emerald-950/30">
                  <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                    Organização
                  </p>
                  <p className="mt-1 text-sm font-bold text-slate-900 dark:text-white">
                    Receitas &amp; Gastos
                  </p>
                  <div className="mt-2 h-1.5 w-full rounded-full bg-emerald-200 dark:bg-emerald-900">
                    <div className="h-full w-4/5 rounded-full bg-emerald-500" />
                  </div>
                </div>
                <div className="rounded-2xl border border-blue-200/70 bg-blue-50/50 p-3.5 dark:border-blue-900/40 dark:bg-blue-950/30">
                  <p className="text-[11px] font-medium text-blue-700 dark:text-blue-300">
                    Planejamento
                  </p>
                  <p className="mt-1 text-sm font-bold text-slate-900 dark:text-white">
                    Metas &amp; Reserva
                  </p>
                  <div className="mt-2 h-1.5 w-full rounded-full bg-blue-200 dark:bg-blue-900">
                    <div className="h-full w-2/3 rounded-full bg-blue-600" />
                  </div>
                </div>
                <div className="rounded-2xl border border-violet-200/70 bg-violet-50/50 p-3.5 dark:border-violet-900/40 dark:bg-violet-950/30">
                  <p className="text-[11px] font-medium text-violet-700 dark:text-violet-300">
                    Crescimento
                  </p>
                  <p className="mt-1 text-sm font-bold text-slate-900 dark:text-white">
                    Patrimônio
                  </p>
                  <div className="mt-2 h-1.5 w-full rounded-full bg-violet-200 dark:bg-violet-900">
                    <div className="h-full w-3/4 rounded-full bg-violet-500" />
                  </div>
                </div>
              </div>

              {/* Gráfico Vetorial Ilustrativo de Evolução Patrimonial */}
              <div className="mt-5 rounded-2xl border border-slate-100 bg-slate-50/80 p-4 dark:border-slate-800 dark:bg-slate-950/60">
                <div className="mb-3 flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-700 dark:text-slate-200">
                    Evolução e equilíbrio mensal
                  </span>
                  <span className="text-[11px] text-slate-400">Gráfico ilustrativo</span>
                </div>
                <svg
                  viewBox="0 0 360 120"
                  className="h-28 w-full"
                  role="img"
                  aria-label="Ilustração decorativa de evolução financeira"
                >
                  <defs>
                    <linearGradient id="heroAreaGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#10B981" stopOpacity="0.32" />
                      <stop offset="100%" stopColor="#10B981" stopOpacity="0.02" />
                    </linearGradient>
                  </defs>
                  {/* Barras ilustrativas sutis */}
                  {[28, 82, 136, 190, 244, 298].map((x, idx) => {
                    const h = [36, 48, 44, 62, 74, 88][idx];
                    return (
                      <rect
                        key={x}
                        x={x}
                        y={108 - h}
                        width="24"
                        height={h}
                        rx="6"
                        className="fill-blue-500/20 dark:fill-blue-400/20"
                      />
                    );
                  })}
                  {/* Curva de crescimento */}
                  <path
                    d="M 40 82 C 95 72, 130 76, 175 56 C 225 36, 265 40, 315 18 L 315 108 L 40 108 Z"
                    fill="url(#heroAreaGrad)"
                  />
                  <path
                    d="M 40 82 C 95 72, 130 76, 175 56 C 225 36, 265 40, 315 18"
                    fill="none"
                    stroke="#10B981"
                    strokeWidth="3"
                    strokeLinecap="round"
                  />
                  {[
                    [40, 82],
                    [175, 56],
                    [315, 18],
                  ].map(([cx, cy]) => (
                    <circle
                      key={`${cx}-${cy}`}
                      cx={cx}
                      cy={cy}
                      r="4.5"
                      className="fill-emerald-500 stroke-white dark:stroke-slate-900"
                      strokeWidth="2"
                    />
                  ))}
                </svg>
              </div>

              <div className="mt-4 flex items-center justify-between rounded-xl bg-blue-50/70 px-3.5 py-2.5 text-xs text-blue-900 dark:bg-blue-950/40 dark:text-blue-200">
                <span className="font-medium">
                  Pronto para montar seu painel com números 100% reais
                </span>
                <Sparkles className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2.2. Seção — Conheça o FinanSmart */}
      <section id="conheca" className="scroll-mt-20 py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-5">
              <span className="text-xs font-bold tracking-wider text-blue-600 uppercase dark:text-blue-400">
                Conheça o FinanSmart
              </span>
              <h2 className="font-display text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                Clareza financeira sem complicação
              </h2>
              <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300 sm:text-base">
                O FinanSmart é uma plataforma de gestão financeira pessoal criada para ajudar você a
                enxergar sua vida financeira com simplicidade — sem jargões difíceis e sem precisar
                ser especialista em finanças.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:col-span-7">
              {ABOUT_POINTS.map((point) => (
                <div
                  key={point}
                  className="flex items-start gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/60 p-4 transition-colors hover:border-blue-300 dark:border-slate-800 dark:bg-slate-900/60 dark:hover:border-blue-700"
                >
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-500" />
                  <span className="text-sm font-medium text-slate-800 dark:text-slate-200">
                    {point}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 2.3. Seção — Como funciona? */}
      <section
        id="como-funciona"
        className="scroll-mt-20 border-y border-slate-200/70 bg-slate-50/70 py-16 dark:border-slate-800/70 dark:bg-slate-900/40 sm:py-20"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <span className="text-xs font-bold tracking-wider text-blue-600 uppercase dark:text-blue-400">
              Como funciona
            </span>
            <h2 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              Quatro passos para transformar sua relação com o dinheiro
            </h2>
          </div>

          <div className="mt-12 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {HOW_IT_WORKS.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.step}
                  className="relative flex flex-col rounded-2xl border border-slate-200 bg-white p-6 shadow-xs transition-all hover:-translate-y-0.5 hover:border-blue-300 hover:shadow-md dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="mb-4 flex items-center justify-between">
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400">
                      <Icon className="h-5 w-5" />
                    </div>
                    <span className="font-display text-2xl font-extrabold text-slate-200 dark:text-slate-700">
                      {item.step}
                    </span>
                  </div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                    {item.desc}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 2.4. Seção — Funcionalidades */}
      <section id="funcionalidades" className="scroll-mt-20 py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <span className="text-xs font-bold tracking-wider text-blue-600 uppercase dark:text-blue-400">
              Funcionalidades
            </span>
            <h2 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              Tudo o que você precisa para gerenciar suas finanças pessoais
            </h2>
            <p className="mt-3 text-sm text-slate-600 dark:text-slate-400 sm:text-base">
              Módulos integrados que trabalham juntos para oferecer uma visão completa do seu mês e
              do seu longo prazo.
            </p>
          </div>

          <div className="mt-12 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((feat) => {
              const Icon = feat.icon;
              return (
                <div
                  key={feat.title}
                  className="group rounded-2xl border border-slate-200/80 bg-white p-6 transition-all hover:border-blue-300 hover:shadow-md dark:border-slate-800 dark:bg-slate-900/90 dark:hover:border-blue-700"
                >
                  <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-blue-600 transition-colors group-hover:bg-blue-600 group-hover:text-white dark:bg-slate-800 dark:text-blue-400">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    {feat.title}
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                    {feat.desc}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 2.5. Seção — Para quem é o FinanSmart? */}
      <section
        id="para-quem"
        className="scroll-mt-20 border-y border-slate-200/70 bg-slate-50/70 py-16 dark:border-slate-800/70 dark:bg-slate-900/40 sm:py-20"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <span className="text-xs font-bold tracking-wider text-blue-600 uppercase dark:text-blue-400">
              Para quem é
            </span>
            <h2 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              Feito para cada fase da sua jornada financeira
            </h2>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {AUDIENCE_PROFILES.map((profile) => {
              const Icon = profile.icon;
              return (
                <div
                  key={profile.text}
                  className="flex items-start gap-3.5 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400">
                    <Icon className="h-5 w-5" />
                  </div>
                  <p className="text-sm font-medium leading-relaxed text-slate-700 dark:text-slate-200">
                    {profile.text}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 2.6. Seção — Por que utilizar o FinanSmart? */}
      <section id="diferenciais" className="scroll-mt-20 py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <span className="text-xs font-bold tracking-wider text-blue-600 uppercase dark:text-blue-400">
              Por que escolher
            </span>
            <h2 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              Por que utilizar o FinanSmart?
            </h2>
          </div>

          <div className="mt-12 grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
            {WHY_FINANSMART.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="rounded-2xl border border-slate-200/80 bg-slate-50/50 p-6 dark:border-slate-800 dark:bg-slate-900/60"
                >
                  <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    {item.title}
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                    {item.desc}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 2.7. Seção final — Call to Action */}
      <section className="py-16 sm:py-20">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
          <div className="relative overflow-hidden rounded-3xl bg-slate-950 px-6 py-14 text-center text-white shadow-xl sm:px-12">
            <div className="pointer-events-none absolute -top-20 -right-20 h-72 w-72 rounded-full bg-blue-600/30 blur-3xl" />
            <div className="pointer-events-none absolute -bottom-20 -left-20 h-72 w-72 rounded-full bg-emerald-500/25 blur-3xl" />

            <div className="relative z-10 mx-auto max-w-2xl space-y-5">
              <h2 className="font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
                Seu futuro financeiro começa com uma boa organização.
              </h2>
              <p className="text-sm leading-relaxed text-slate-300 sm:text-base">
                Comece gratuitamente, organize suas finanças e tenha mais clareza para tomar
                decisões sobre seu dinheiro.
              </p>

              <div className="flex flex-wrap items-center justify-center gap-3 pt-3">
                <Button
                  size="lg"
                  variant="success"
                  onClick={() => navigate(user ? '/dashboard' : '/cadastro')}
                >
                  {user ? 'Ir para meu Dashboard' : 'Criar minha conta'}
                  <ArrowRight className="h-4 w-4" />
                </Button>
                <Button
                  size="lg"
                  variant="outline"
                  className="border-white/25 bg-white/10 text-white hover:bg-white/20 dark:border-white/25 dark:bg-white/10 dark:text-white dark:hover:bg-white/20"
                  onClick={() => navigate(user ? '/dashboard' : '/login')}
                >
                  Acessar FinanSmart
                </Button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2.8. Footer */}
      <footer className="border-t border-slate-200 bg-slate-50 py-12 dark:border-slate-800 dark:bg-slate-950">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 gap-8 md:grid-cols-4">
            <div className="space-y-3 md:col-span-2">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-blue-600 text-white">
                  <TrendingUp className="h-5 w-5" />
                </div>
                <span className="font-display text-lg font-extrabold text-slate-900 dark:text-white">
                  FinanSmart
                </span>
              </div>
              <p className="max-w-sm text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                Plataforma de gestão financeira pessoal inteligente para organizar gastos, planejar
                orçamentos, economizar com propósito e acompanhar sua evolução patrimonial.
              </p>
            </div>

            <div className="space-y-2.5">
              <h4 className="text-xs font-bold tracking-wider text-slate-800 uppercase dark:text-slate-200">
                Navegação
              </h4>
              <ul className="space-y-2 text-xs text-slate-500 dark:text-slate-400">
                {NAV_LINKS.map((link) => (
                  <li key={link.href}>
                    <a
                      href={link.href}
                      onClick={(e) => {
                        e.preventDefault();
                        scrollToSection(link.href);
                      }}
                      className="transition-colors hover:text-blue-600 dark:hover:text-blue-400"
                    >
                      {link.label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>

            <div className="space-y-2.5">
              <h4 className="text-xs font-bold tracking-wider text-slate-800 uppercase dark:text-slate-200">
                Acesso &amp; Legal
              </h4>
              <ul className="space-y-2 text-xs text-slate-500 dark:text-slate-400">
                <li>
                  <button
                    type="button"
                    onClick={() => navigate(user ? '/dashboard' : '/login')}
                    className="cursor-pointer transition-colors hover:text-blue-600 dark:hover:text-blue-400"
                  >
                    {user ? 'Acessar Dashboard' : 'Entrar (Login)'}
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => navigate('/cadastro')}
                    className="cursor-pointer transition-colors hover:text-blue-600 dark:hover:text-blue-400"
                  >
                    Criar conta (Cadastro)
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => navigate('/privacidade')}
                    className="cursor-pointer transition-colors hover:text-blue-600 dark:hover:text-blue-400"
                  >
                    Política de privacidade
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => navigate('/termos')}
                    className="cursor-pointer transition-colors hover:text-blue-600 dark:hover:text-blue-400"
                  >
                    Termos de uso
                  </button>
                </li>
              </ul>
            </div>
          </div>

          <div className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-6 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
            <p>© {new Date().getFullYear()} FinanSmart. Todos os direitos reservados.</p>
            <p>
              Nota: Política de privacidade e Termos de uso devem ser redigidos antes da publicação
              pública.
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
};
