# FinanSmart — Gestão Financeira Pessoal Inteligente

**URL pública em produção (Vercel + HTTPS):** https://finansmart-sandy.vercel.app  
**Alias alternativo:** https://finansmart-bielmonetas-projects.vercel.app

Plataforma web completa, moderna e responsiva para controle financeiro pessoal, planejamento de orçamentos, identificação de oportunidades de economia, metas financeiras, reserva de emergência, investimentos e cartões de crédito com parcelamento sem duplicidade.

## Tecnologias utilizadas

- **Frontend:** React 19, TypeScript, Vite 6 e Tailwind CSS v4 (tema claro e escuro)
- **Gráficos e Relatórios:** Recharts, `jsPDF` + `jspdf-autotable` (PDF) e exportação/importação CSV (UTF-8 BOM)
- **Testes:** Vitest
- **Precisão Financeira:** Motor baseado em centavos inteiros ([src/lib/money.ts](src/lib/money.ts))
- **Banco de Dados e Autenticação:** Integração nativa com **Supabase Auth + PostgreSQL (Row Level Security)** ([src/services/supabaseClient.ts](src/services/supabaseClient.ts), [supabase/schema.sql](supabase/schema.sql)), com fallback automático para armazenamento local isolado por usuário quando as variáveis não estiverem definidas
- **Hospedagem:** Vercel ([vercel.json](vercel.json) configurado com rewrites SPA e cabeçalhos HTTP de segurança)

## Pré-requisitos

- **Node.js** 20 ou superior
- **npm** 10 ou superior
- Conta no **Supabase** (para autenticação e banco de dados persistente em nuvem)
- Conta na **Vercel** (para publicação em produção com HTTPS)

## Instalação e execução local

```bash
npm install --legacy-peer-deps
npm run dev
```

A aplicação ficará disponível em `http://localhost:5173`.

## Variáveis de ambiente

Copie `.env.example` para `.env.local` (nunca versione `.env` ou `.env.local`) e preencha com as chaves **públicas** do seu projeto Supabase:

```env
VITE_SUPABASE_URL=https://seu-projeto.supabase.co
VITE_SUPABASE_ANON_KEY=sua-chave-publica-anon
```

> **Segurança:** nunca utilize `service_role` key no frontend. Apenas a chave pública `anon` (protegida pelas políticas RLS do PostgreSQL) deve ser exposta ao navegador.

## Conexão e configuração do Supabase

1. No painel do seu projeto Supabase, abra o **SQL Editor** e execute o arquivo [`supabase/schema.sql`](supabase/schema.sql). Ele cria todas as tabelas com `FORCE ROW LEVEL SECURITY`, políticas `auth.uid() = user_id` e a trigger `handle_new_user()` que garante que contas novas iniciem 100% zeradas.
2. Em **Authentication → URL Configuration**:
   - Defina **Site URL** com a URL pública de produção da Vercel (ex.: `https://seu-projeto.vercel.app`).
   - Adicione em **Redirect URLs**:
     - `https://seu-projeto.vercel.app/**`
     - `http://localhost:5173/**` (para desenvolvimento local)
3. Em **Authentication → Providers → Email**, mantenha o provedor de e-mail ativo. Para produção com maior entregabilidade de e-mails de confirmação e recuperação de senha, recomenda-se configurar um **SMTP personalizado** em *Project Settings → Authentication → SMTP Settings*.

## Testes e build de produção

```bash
npm test
npm run build
```

O build otimizado (com code-splitting para React, Recharts, jsPDF e ícones) é gerado em `dist/`.

## Deploy na Vercel

1. Conecte este repositório GitHub na **Vercel** (ou utilize a Vercel CLI / plugin oficial).
2. Configurações detectadas automaticamente via `vercel.json`:
   - **Framework Preset:** Vite
   - **Install Command:** `npm install --legacy-peer-deps`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
3. Cadastre as variáveis `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` em **Settings → Environment Variables** (Production e Preview).
4. **Deploy automático:**
   - Push em `main` → publicação automática em produção com HTTPS.
   - Pull requests e branches de desenvolvimento → URLs automáticas de Preview.

## Páginas jurídicas pendentes antes da publicação pública

As rotas `/privacidade` e `/termos` estão preparadas com aviso transparente indicando que a Política de Privacidade (LGPD) e os Termos de Uso precisam ser redigidos e revisados juridicamente antes da disponibilização comercial.
