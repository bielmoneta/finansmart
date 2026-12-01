import React, { useEffect, useState } from 'react';
import {
  TrendingUp,
  ShieldCheck,
  Sparkles,
  PiggyBank,
  ArrowRight,
  ArrowLeft,
  Lock,
  Eye,
  EyeOff,
  Sun,
  Moon,
  MailCheck,
  KeyRound,
} from 'lucide-react';
import { useFinance } from '@/context/FinanceContext';
import { Button, Input } from '@/components/ui/Primitives';
import { isSupabaseEnabled } from '@/services/supabaseClient';
import {
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  validatePasswordPolicy,
} from '@/services/storage';
import { logSecurityEvent } from '@/lib/securityLog';

interface AuthScreenProps {
  initialMode: 'login' | 'register' | 'recover';
}

export const AuthScreen: React.FC<AuthScreenProps> = ({ initialMode }) => {
  const {
    login,
    register,
    requestPasswordReset,
    completePasswordReset,
    recoveryToken,
    navigate,
    theme,
    toggleTheme,
  } = useFinance();

  const [mode, setMode] = useState<'login' | 'register' | 'recover'>(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [infoMessage, setInfoMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [cooldownUntil, setCooldownUntil] = useState(0);
  const [cooldownRemaining, setCooldownRemaining] = useState(0);

  useEffect(() => {
    setMode(initialMode);
    setError('');
    setInfoMessage('');
  }, [initialMode]);

  useEffect(() => {
    if (cooldownUntil <= Date.now()) {
      setCooldownRemaining(0);
      return;
    }
    const updateRemaining = () => {
      const secs = Math.max(0, Math.ceil((cooldownUntil - Date.now()) / 1000));
      setCooldownRemaining(secs);
    };
    updateRemaining();
    const timer = window.setInterval(updateRemaining, 500);
    return () => window.clearInterval(timer);
  }, [cooldownUntil]);

  const switchMode = (nextMode: 'login' | 'register' | 'recover') => {
    setMode(nextMode);
    setError('');
    setInfoMessage('');
    const target =
      nextMode === 'login'
        ? '/login'
        : nextMode === 'register'
        ? '/cadastro'
        : '/recuperar-senha';
    navigate(target, { replace: true });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfoMessage('');
    setSubmitting(true);

    try {
      if (mode === 'recover') {
        if (recoveryToken) {
          const pwCheck = validatePasswordPolicy(password);
          if (!pwCheck.ok) {
            setError(pwCheck.error);
            return;
          }
          if (password !== confirmPassword) {
            setError('As senhas informadas não coincidem.');
            return;
          }
          const res = await completePasswordReset(password);
          if (!res.ok) setError(res.error || 'Não foi possível redefinir a senha.');
          return;
        }

        const res = await requestPasswordReset(email);
        if (!res.ok) {
          setError(res.error || 'Não foi possível enviar o link de recuperação.');
        } else {
          setInfoMessage(
            'Se o e-mail estiver cadastrado, você receberá um link seguro para criar uma nova senha.'
          );
        }
        return;
      }

      if (mode === 'login') {
        if (cooldownUntil > Date.now()) {
          const secs = Math.max(1, Math.ceil((cooldownUntil - Date.now()) / 1000));
          logSecurityEvent('auth_login_throttled', { waitSeconds: secs });
          setError(`Muitas tentativas seguidas. Aguarde ${secs}s antes de tentar novamente.`);
          return;
        }
        const res = await login(email, password);
        if (!res.ok) {
          const nextAttempts = failedAttempts + 1;
          setFailedAttempts(nextAttempts);
          if (nextAttempts >= 3) {
            const waitSec = nextAttempts === 3 ? 5 : nextAttempts === 4 ? 10 : 30;
            setCooldownUntil(Date.now() + waitSec * 1000);
            logSecurityEvent('auth_login_throttled', { attempts: nextAttempts, waitSeconds: waitSec });
            setError(
              `${res.error || 'E-mail ou senha incorretos.'} Aguarde ${waitSec}s antes da próxima tentativa.`
            );
          } else {
            setError(res.error || 'Não foi possível autenticar.');
          }
        } else {
          setFailedAttempts(0);
          setCooldownUntil(0);
        }
      } else {
        const pwCheck = validatePasswordPolicy(password);
        if (!pwCheck.ok) {
          setError(pwCheck.error);
          return;
        }
        const res = await register(name, email, password);
        if (!res.ok) {
          setError(res.error || 'Não foi possível criar sua conta.');
        } else if (res.requiresEmailConfirmation) {
          setInfoMessage(
            'Cadastro realizado! Confirme seu endereço de e-mail através do link enviado para acessar seu painel.'
          );
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  const supabaseActive = isSupabaseEnabled();

  return (
    <div className="flex min-h-screen bg-slate-50 dark:bg-slate-950">
      {/* Coluna Visual Esquerda */}
      <div className="relative hidden w-1/2 flex-col justify-between overflow-hidden bg-slate-950 p-12 text-white lg:flex">
        <div className="pointer-events-none absolute -top-24 -right-24 h-96 w-96 rounded-full bg-blue-600/25 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 -left-24 h-96 w-96 rounded-full bg-emerald-500/20 blur-3xl" />

        <div className="relative z-10 flex items-center justify-between">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="flex cursor-pointer items-center gap-3 text-left transition-opacity hover:opacity-90"
          >
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500 to-blue-600 shadow-lg">
              <TrendingUp className="h-6 w-6 text-white" />
            </div>
            <div>
              <span className="font-display text-2xl font-extrabold tracking-tight">FinanSmart</span>
              <p className="text-xs text-slate-400">Gestão Financeira Pessoal Inteligente</p>
            </div>
          </button>
        </div>

        <div className="relative z-10 max-w-lg space-y-6">
          <h1 className="font-display text-4xl leading-tight font-extrabold tracking-tight">
            Assuma o controle do seu dinheiro. Construa o futuro que você deseja.
          </h1>
          <p className="text-base leading-relaxed text-slate-300">
            Sua conta começa completamente zerada, privada e pronta para registrar suas receitas,
            despesas, metas, reserva de emergência e investimentos reais.
          </p>

          <div className="grid grid-cols-1 gap-4 pt-4 sm:grid-cols-2">
            {[
              {
                icon: <Sparkles className="h-5 w-5 text-emerald-400" />,
                title: 'Economize Mais',
                desc: 'Recomendações geradas exclusivamente a partir dos seus gastos reais.',
              },
              {
                icon: <PiggyBank className="h-5 w-5 text-blue-400" />,
                title: 'Metas e Reserva',
                desc: 'Planejamento claro de curto, médio e longo prazo.',
              },
              {
                icon: <ShieldCheck className="h-5 w-5 text-violet-400" />,
                title: 'Dados Isolados',
                desc: 'Cada conta acessa somente os próprios registros financeiros.',
              },
              {
                icon: <Lock className="h-5 w-5 text-amber-400" />,
                title: 'Zero Dados Fictícios',
                desc: 'Ambiente limpo desde o primeiro acesso com precisão em centavos.',
              },
            ].map((item) => (
              <div
                key={item.title}
                className="rounded-2xl border border-white/10 bg-white/5 p-4 backdrop-blur-xs"
              >
                <div className="mb-2">{item.icon}</div>
                <h3 className="text-sm font-semibold">{item.title}</h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-400">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>

        <p className="relative z-10 text-xs text-slate-500">
          {supabaseActive
            ? 'Autenticação segura conectada ao Supabase Auth & PostgreSQL (RLS).'
            : 'Isolamento de dados por conta preparado para Supabase Auth & PostgreSQL (RLS).'}
        </p>
      </div>

      {/* Coluna de Acesso Direita */}
      <div className="flex flex-1 flex-col p-6 sm:p-10">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold text-slate-600 transition-colors hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            Voltar para a página inicial
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Ativar tema claro' : 'Ativar tema escuro'}
            className="cursor-pointer rounded-xl border border-slate-200 bg-white p-2 text-slate-600 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-amber-400 dark:hover:bg-slate-800"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>

        <div className="flex flex-1 flex-col items-center justify-center py-6">
          <div className="w-full max-w-md space-y-6">
            <div className="flex items-center gap-3 lg:hidden">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-blue-600">
                <TrendingUp className="h-5 w-5 text-white" />
              </div>
              <div>
                <span className="font-display text-xl font-extrabold text-slate-900 dark:text-white">
                  FinanSmart
                </span>
                <p className="text-xs text-slate-500">Gestão Financeira Inteligente</p>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-7 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              {mode !== 'recover' && (
                <div className="mb-6 flex rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
                  <button
                    type="button"
                    onClick={() => switchMode('login')}
                    className={`flex-1 cursor-pointer rounded-lg py-2 text-sm font-semibold transition-all ${
                      mode === 'login'
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                        : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                    }`}
                  >
                    Entrar
                  </button>
                  <button
                    type="button"
                    onClick={() => switchMode('register')}
                    className={`flex-1 cursor-pointer rounded-lg py-2 text-sm font-semibold transition-all ${
                      mode === 'register'
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                        : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                    }`}
                  >
                    Criar conta
                  </button>
                </div>
              )}

              <div className="mb-5">
                {mode === 'recover' && (
                  <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400">
                    <KeyRound className="h-5 w-5" />
                  </div>
                )}
                <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                  {mode === 'login'
                    ? 'Acesse seu painel financeiro'
                    : mode === 'register'
                    ? 'Crie sua conta gratuita'
                    : recoveryToken
                    ? 'Definir nova senha'
                    : 'Recuperar acesso'}
                </h2>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  {mode === 'login'
                    ? 'Entre com seu e-mail e senha para carregar seus dados financeiros.'
                    : mode === 'register'
                    ? 'Seu ambiente começa zerado, privado e pronto para registrar suas finanças reais.'
                    : recoveryToken
                    ? `Escolha uma nova senha segura com no mínimo ${MIN_PASSWORD_LENGTH} caracteres.`
                    : 'Informe o e-mail da sua conta para receber o link de redefinição de senha.'}
                </p>
              </div>

              <form onSubmit={handleSubmit} className="space-y-4">
                {mode === 'register' && (
                  <Input
                    label="Seu nome"
                    placeholder="Ex: Gabriel Silva"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                    autoComplete="name"
                  />
                )}

                {!(mode === 'recover' && recoveryToken) && (
                  <Input
                    label="E-mail"
                    type="email"
                    placeholder="voce@exemplo.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    autoComplete="email"
                  />
                )}

                {(mode !== 'recover' || recoveryToken) && (
                  <div className="relative">
                    <Input
                      label={recoveryToken ? 'Nova senha' : 'Senha'}
                      type={showPassword ? 'text' : 'password'}
                      placeholder={
                        mode === 'register' || recoveryToken
                          ? `Mínimo ${MIN_PASSWORD_LENGTH} caracteres`
                          : 'Sua senha'
                      }
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      minLength={mode === 'login' ? 1 : MIN_PASSWORD_LENGTH}
                      maxLength={MAX_PASSWORD_LENGTH}
                      autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-3 bottom-2.5 text-slate-400 hover:text-slate-600"
                      aria-label="Mostrar ou ocultar senha"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                )}

                {mode === 'recover' && recoveryToken && (
                  <Input
                    label="Confirmar nova senha"
                    type={showPassword ? 'text' : 'password'}
                    placeholder="Repita a nova senha"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    required
                    minLength={MIN_PASSWORD_LENGTH}
                    maxLength={MAX_PASSWORD_LENGTH}
                    autoComplete="new-password"
                  />
                )}

                {mode === 'login' && (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => switchMode('recover')}
                      className="cursor-pointer text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400"
                    >
                      Esqueci minha senha
                    </button>
                  </div>
                )}

                {error && (
                  <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
                    {error}
                  </div>
                )}

                {infoMessage && (
                  <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-200">
                    <MailCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                    <span>{infoMessage}</span>
                  </div>
                )}

                <Button
                  type="submit"
                  className="w-full"
                  size="lg"
                  disabled={submitting || (mode === 'login' && cooldownRemaining > 0)}
                >
                  {submitting
                    ? 'Processando...'
                    : mode === 'login' && cooldownRemaining > 0
                    ? `Aguarde ${cooldownRemaining}s...`
                    : mode === 'login'
                    ? 'Entrar no FinanSmart'
                    : mode === 'register'
                    ? 'Criar minha conta'
                    : recoveryToken
                    ? 'Salvar nova senha'
                    : 'Enviar link de recuperação'}
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </form>

              <p className="mt-5 text-center text-xs text-slate-500 dark:text-slate-400">
                {mode === 'login' ? (
                  <>
                    Ainda não tem conta?{' '}
                    <button
                      type="button"
                      onClick={() => switchMode('register')}
                      className="cursor-pointer font-semibold text-blue-600 hover:underline dark:text-blue-400"
                    >
                      Começar gratuitamente
                    </button>
                  </>
                ) : (
                  <>
                    Lembrou sua senha ou já possui conta?{' '}
                    <button
                      type="button"
                      onClick={() => switchMode('login')}
                      className="cursor-pointer font-semibold text-blue-600 hover:underline dark:text-blue-400"
                    >
                      Voltar para o login
                    </button>
                  </>
                )}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
