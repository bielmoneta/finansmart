import React, { useEffect, useRef, useState } from 'react';
import { Bot, Send, Sparkles, User, ShieldCheck, Trash2 } from 'lucide-react';
import { useFinance } from '@/context/FinanceContext';
import { AssistantMessage, generateAssistantReply } from '@/lib/assistantEngine';
import { formatMonthLabel } from '@/lib/date';
import { generateId } from '@/services/storage';
import { Badge, Button, Card } from '@/components/ui/Primitives';

const SUGGESTED_QUESTIONS = [
  'Onde estou gastando mais dinheiro?',
  'Como posso economizar R$ 200 por mês?',
  'Quanto posso gastar com lazer neste mês?',
  'Quanto preciso guardar para comprar um computador?',
  'Estou gastando mais do que deveria?',
  'Como posso melhorar minha situação financeira?',
];

function renderMarkdownLite(text: string): React.ReactNode {
  return text.split('\n').map((line, idx) => {
    const parts = line.split(/(\*\*.*?\*\*|\*.*?\*)/g);
    return (
      <p key={idx} className={line.trim() === '' ? 'h-2' : 'leading-relaxed'}>
        {parts.map((part, pIdx) => {
          if (part.startsWith('**') && part.endsWith('**')) {
            return (
              <strong key={pIdx} className="font-semibold text-slate-900 dark:text-white">
                {part.slice(2, -2)}
              </strong>
            );
          }
          if (part.startsWith('*') && part.endsWith('*')) {
            return (
              <em key={pIdx} className="italic">
                {part.slice(1, -1)}
              </em>
            );
          }
          return <React.Fragment key={pIdx}>{part}</React.Fragment>;
        })}
      </p>
    );
  });
}

export const AssistantPage: React.FC = () => {
  const { data, activeMonth } = useFinance();
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<AssistantMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      timestamp: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
      content:
        'Olá! Sou **Meu Assistente Financeiro**. Analiso exclusivamente os dados reais cadastrados na sua conta para responder dúvidas sobre gastos, orçamentos, metas, reserva de emergência, cartões e caminhos práticos para economizar.\n\nEscolha uma pergunta sugerida abaixo ou digite a sua dúvida!',
    },
  ]);

  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages]);

  if (!data) return null;

  const askQuestion = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    const nowTime = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

    const userMsg: AssistantMessage = {
      id: generateId('msg'),
      role: 'user',
      content: trimmed,
      timestamp: nowTime,
    };

    const reply = generateAssistantReply(trimmed, data, activeMonth);
    const botMsg: AssistantMessage = {
      id: generateId('msg'),
      role: 'assistant',
      content: reply.content,
      highlights: reply.highlights,
      timestamp: nowTime,
    };

    setMessages((prev) => [...prev, userMsg, botMsg]);
    setInput('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    askQuestion(input);
  };

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-600 to-emerald-500 text-white shadow-sm">
            <Bot className="h-6 w-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                Meu Assistente Financeiro
              </h2>
              <Badge tone="info">Dados de {formatMonthLabel(activeMonth, true)}</Badge>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Consultoria contextualizada com base em cálculos e regras locais sobre seus dados reais.
            </p>
          </div>
        </div>

        {messages.length > 1 && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setMessages((prev) => [prev[0]])}
          >
            <Trash2 className="h-4 w-4" />
            Limpar conversa
          </Button>
        )}
      </div>

      {/* Perguntas Rápidas */}
      <div className="flex flex-wrap gap-2">
        {SUGGESTED_QUESTIONS.map((q) => (
          <button
            key={q}
            type="button"
            onClick={() => askQuestion(q)}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 transition-all hover:border-blue-400 hover:bg-blue-50/60 hover:text-blue-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-blue-500 dark:hover:text-blue-300"
          >
            <Sparkles className="h-3 w-3 text-blue-500" />
            {q}
          </button>
        ))}
      </div>

      {/* Área de Chat */}
      <Card padding="none" className="flex h-[520px] flex-col overflow-hidden">
        <div ref={scrollRef} className="flex-1 space-y-4 overflow-y-auto p-5">
          {messages.map((m) => (
            <div
              key={m.id}
              className={`flex gap-3 ${m.role === 'user' ? 'flex-row-reverse' : 'flex-row'}`}
            >
              <div
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
                  m.role === 'user'
                    ? 'bg-blue-600 text-white'
                    : 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400'
                }`}
              >
                {m.role === 'user' ? <User className="h-4 w-4" /> : <Bot className="h-4 w-4" />}
              </div>

              <div
                className={`max-w-[82%] space-y-2.5 rounded-2xl px-4 py-3 text-sm ${
                  m.role === 'user'
                    ? 'bg-blue-600 text-white'
                    : 'border border-slate-200/80 bg-slate-50/80 text-slate-700 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-200'
                }`}
              >
                <div className="space-y-1 text-xs sm:text-sm">
                  {m.role === 'user' ? <p>{m.content}</p> : renderMarkdownLite(m.content)}
                </div>

                {m.highlights && m.highlights.length > 0 && (
                  <div className="grid grid-cols-1 gap-2 pt-1 sm:grid-cols-3">
                    {m.highlights.map((h) => (
                      <div
                        key={h.label}
                        className="rounded-xl border border-slate-200/70 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-900"
                      >
                        <p className="text-[10px] font-medium text-slate-400">{h.label}</p>
                        <p
                          className={`tabular-nums text-xs font-bold ${
                            h.tone === 'positive'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : h.tone === 'negative'
                              ? 'text-red-600 dark:text-red-400'
                              : 'text-blue-600 dark:text-blue-400'
                          }`}
                        >
                          {h.value}
                        </p>
                      </div>
                    ))}
                  </div>
                )}

                <p
                  className={`text-[10px] ${
                    m.role === 'user' ? 'text-blue-100' : 'text-slate-400'
                  }`}
                >
                  {m.timestamp}
                </p>
              </div>
            </div>
          ))}
        </div>

        {/* Input */}
        <form
          onSubmit={handleSubmit}
          className="flex items-center gap-2 border-t border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Pergunte sobre seus gastos, metas, orçamento, cartões ou economia..."
            className="h-11 flex-1 rounded-xl border border-slate-300 bg-slate-50 px-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
          <Button type="submit" size="lg" disabled={!input.trim()}>
            <Send className="h-4 w-4" />
            Enviar
          </Button>
        </form>
      </Card>

      {/* Nota de Privacidade e Responsabilidade */}
      <div className="flex items-start gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
        <p>
          O assistente processa localmente seus lançamentos com transparência: não inventa dados,
          não promete retornos financeiros e sempre considera liquidez e risco. Caso integre uma
          API externa de IA no futuro, as chaves devem permanecer exclusivamente no backend.
        </p>
      </div>
    </div>
  );
};
