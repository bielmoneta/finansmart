# Segurança, Resposta a Incidentes e Privacidade — FinanSmart

Este documento consolida a arquitetura de segurança, os controles implementados, as limitações conhecidas, o plano de resposta a incidentes e as diretrizes de conformidade com a **LGPD (Lei nº 13.709/2018)** do **FinanSmart**.

> **Transparência:** segurança absoluta não existe. Os controles abaixo reduzem riscos de forma sistemática e mensurável e devem passar por revisões periódicas.

---

## 1. Arquitetura de Segurança

| Camada | Tecnologia | Controles Aplicados |
|---|---|---|
| **Frontend (SPA)** | React 19 + TypeScript + Vite | Escape automático contra XSS, zero `dangerouslySetInnerHTML`/`innerHTML`/`eval`, guarda de rotas privadas, validação de formulários, sanitização de importação/exportação CSV/JSON, proteção contra PAN em cartões. |
| **Hospedagem & Transporte** | Vercel (HTTPS/TLS obrigatório) | HSTS (`max-age=63072000; includeSubDomains; preload`), `Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, proteção de preview deployments. |
| **Autenticação** | Supabase Auth | Tokens JWT assinados com expiração + renovação controlada, política mínima de 8 caracteres (suporte até 128 caracteres), backoff progressivo no cliente, mensagens de erro genéricas sem vazamento interno, validação de `redirect_to`. |
| **Banco de Dados** | Supabase PostgreSQL | `ENABLE ROW LEVEL SECURITY` + `FORCE ROW LEVEL SECURITY` em todas as 12 tabelas `public.*`, privilégios mínimos (`SELECT/INSERT/UPDATE/DELETE` apenas para `authenticated`; `anon` e `PUBLIC` revogados; `TRUNCATE/TRIGGER/REFERENCES` revogados), `CHECK` constraints de tamanho/estrutura/propriedade e triggers de imutabilidade de `user_id`/`profiles.id`. |
| **Armazenamento no Navegador** | Memória + Sessão Supabase | Quando conectado ao Supabase, os dados financeiros **não** são espelhados em `localStorage`; permanecem apenas na memória da aba e no PostgreSQL (RLS), com limpeza de resíduos no login e no logout. |

---

## 2. Matriz de Isolamento e RLS (PostgreSQL)

Todas as 12 tabelas no schema `public` possuem:
- `ENABLE ROW LEVEL SECURITY` e `FORCE ROW LEVEL SECURITY`;
- Política restrita a `TO authenticated` exigindo `(select auth.uid()) = user_id` (ou `= id` em `public.profiles`) em `USING` e `WITH CHECK`;
- Trigger `BEFORE UPDATE` impedindo reatribuição de `user_id` (ou `id` em `profiles`);
- Zero acesso para `anon` e `PUBLIC`, e `TRUNCATE`, `TRIGGER` e `REFERENCES` revogados de `authenticated`.

Na tabela principal `public.user_financial_workspaces`, há ainda 3 `CHECK` constraints no servidor:
1. `chk_workspace_payload_object`: exige `jsonb_typeof(payload) = 'object'`;
2. `chk_workspace_payload_size`: limita o payload a `2.097.152` bytes (2 MB);
3. `chk_workspace_owner_consistency`: impede divergência entre `payload->>'ownerUserId'` e `user_id`.

---

## 3. Gestão de Segredos e Variáveis de Ambiente

- **Permitido no frontend (`VITE_*`):** somente `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` (utilizando a chave pública `sb_publishable_*`, sempre protegida por RLS).
- **Proibido no frontend e no Git:** `service_role` key, `sb_secret_*`, senhas de banco (`DATABASE_URL`), tokens de deploy e chaves privadas.
- Arquivos `.env` locais são ignorados pelo `.gitignore`; apenas `.env.example` (sem valores reais) é versionado.

---

## 4. Segurança de Dependências e Plano de Atualização

- A auditoria identificou versões com avisos conhecidos em `jspdf@2.5.2` (e dependência transitiva `dompurify@2.5.9`), utilizada exclusivamente para exportação local de relatórios PDF no navegador.
- **Procedimento obrigatório em ambiente com acesso ao npm registry:**
  1. Executar `npm audit` para inspecionar os CVEs exatos;
  2. Atualizar `jspdf` (`npm install jspdf@latest --legacy-peer-deps`) verificando compatibilidade com `jspdf-autotable`;
  3. Executar `npm test` e `npm run build`;
  4. Validar manualmente a geração de PDF na página `/relatorios` antes de publicar;
  5. Habilitar **GitHub Dependabot** no repositório `bielmoneta/finansmart`.

---

## 5. Logs e Monitoramento

- O módulo `src/lib/securityLog.ts` registra eventos operacionais relevantes (falhas de login, throttling, expiração de sessão, falhas de sincronização, importações rejeitadas) exclusivamente em buffer limitado em memória.
- Campos sensíveis (senhas, tokens, JWTs, e-mails, valores financeiros, CVV) são automaticamente redigidos como `[REDACTED]`.
- Para produção, recomenda-se monitorar os logs nativos do **Supabase Auth / Postgres Logs** e **Vercel Runtime / Analytics** para picos de erros 4xx/5xx ou tentativas repetidas de login.

---

## 6. Plano de Resposta a Incidentes

Caso haja suspeita ou confirmação de comprometimento (vazamento de credencial, acesso indevido, anomalia de banco ou vulnerabilidade explorada):

1. **Contenção imediata (0–30 min):**
   - **Revogar chaves comprometidas:** rotacionar chaves no painel do Supabase (*Settings → API Keys*) e atualizar `VITE_SUPABASE_ANON_KEY` na Vercel + redeploy imediato. Se uma `service_role` ou senha do PostgreSQL for exposta, rotacioná-la imediatamente no painel Supabase.
   - **Encerrar sessões suspeitas:** invalidar sessões do usuário afetado via Supabase Auth (*Authentication → Users*) ou rotacionar o JWT Secret do projeto em caso de comprometimento amplo.
   - **Bloquear abusos:** ativar modo de ataque / regras no Vercel Firewall ou pausar temporariamente o projeto se houver exfiltração ativa.
2. **Preservação e investigação:**
   - Coletar logs do **Supabase Auth**, **PostgREST/Postgres** e **Vercel Deployments** preservando timestamps e IPs sem alterar evidências.
   - Identificar causa raiz, escopo de usuários e dados potencialmente afetados.
3. **Erradicação e recuperação:**
   - Corrigir a vulnerabilidade (código, política RLS ou dependência), validar com testes automatizados e publicar via deploy controlado.
   - Caso haja corrupção de dados, restaurar backup no Supabase (nota: no plano Free do Supabase não há PITR automático; recomenda-se backups manuais/exportações periódicas e migração para Pro/PITR quando houver base de usuários em produção).
4. **Comunicação e pós-incidente (LGPD):**
   - Avaliar risco relevante aos titulares conforme Art. 48 da LGPD e diretrizes da ANPD; comunicar titulares afetados e a ANPD dentro dos prazos legais quando aplicável.
   - Documentar lições aprendidas e adicionar testes de regressão em `src/lib/security.test.ts`.

---

## 7. Privacidade e Direitos dos Titulares (LGPD)

- **Minimização de dados:** coletam-se apenas nome, e-mail e registros financeiros informados manualmente pelo titular. O sistema não coleta CPF, senhas bancárias, CVV ou números completos de cartões de crédito (e bloqueia sequências numéricas de 13–19 dígitos nos campos de cartões).
- **Livre acesso e portabilidade:** disponíveis diretamente em `/configuracoes` via exportação completa em JSON e CSV.
- **Exclusão de dados e de conta:**
  - O usuário pode zerar seus registros financeiros em `/configuracoes`;
  - A exclusão definitiva da conta em `auth.users` (com remoção em cascata via `ON DELETE CASCADE` em todas as 12 tabelas) deve ser implementada via Edge Function autenticada com reautenticação/confirmação explícita e avaliação de retenção legal antes de ir ao ar para público amplo.
- **Pendência jurídica explícita:** as páginas `/privacidade` e `/termos` exibem aviso transparente de reserva e precisam receber redação e revisão jurídica profissional antes da operação comercial aberta ao público, incluindo definição do canal oficial de contato do Encarregado (DPO).

---

## 8. Como Executar os Testes de Segurança

```bash
# Testes automatizados (motor financeiro + suíte de segurança)
npm test

# Verificação de tipos e build de produção
npm run build
```
