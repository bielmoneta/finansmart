import React, { useEffect, useState } from 'react';
import {
  ExpenseKind,
  PAYMENT_METHOD_LABELS,
  PaymentMethod,
  RECURRENCE_LABELS,
  RecurrenceType,
  Transaction,
  TransactionType,
} from '@/types/finance';
import { useFinance } from '@/context/FinanceContext';
import { Button, Input, Modal, Select } from '@/components/ui/Primitives';
import { formatCentsForInput, parseBRLToCents } from '@/lib/money';
import { clampDayInMonth, currentMonthKey, todayISO } from '@/lib/date';

interface TransactionModalProps {
  open: boolean;
  onClose: () => void;
  editing?: Transaction | null;
  defaultType?: TransactionType;
}

export const TransactionModal: React.FC<TransactionModalProps> = ({
  open,
  onClose,
  editing,
  defaultType = 'expense',
}) => {
  const { activeMonth, incomeCategories, expenseCategories, addTransaction, updateTransaction } =
    useFinance();

  const [type, setType] = useState<TransactionType>(defaultType);
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('');
  const [date, setDate] = useState(todayISO());
  const [recurrence, setRecurrence] = useState<RecurrenceType>('unica');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('pix');
  const [expenseType, setExpenseType] = useState<ExpenseKind>('variavel');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    if (editing) {
      setType(editing.type);
      setDescription(editing.description);
      setAmount(formatCentsForInput(editing.amountCents));
      setCategory(editing.category);
      setDate(editing.date);
      setRecurrence(editing.recurrence);
      setPaymentMethod(editing.paymentMethod || 'pix');
      setExpenseType(editing.expenseType || 'variavel');
      setNotes(editing.notes || '');
    } else {
      const today = todayISO();
      const defaultDate =
        activeMonth === currentMonthKey()
          ? today
          : clampDayInMonth(activeMonth, Number(today.slice(8, 10)) || 1);
      setType(defaultType);
      setDescription('');
      setAmount('');
      setCategory(defaultType === 'income' ? incomeCategories[0] : expenseCategories[0]);
      setDate(defaultDate);
      setRecurrence('unica');
      setPaymentMethod('pix');
      setExpenseType('variavel');
      setNotes('');
    }
  }, [open, editing, defaultType, activeMonth, incomeCategories, expenseCategories]);

  const categories = type === 'income' ? incomeCategories : expenseCategories;

  const handleTypeChange = (nextType: TransactionType) => {
    setType(nextType);
    const nextList = nextType === 'income' ? incomeCategories : expenseCategories;
    if (!nextList.includes(category)) {
      setCategory(nextList[0] || '');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const trimmedDesc = description.trim();
    if (trimmedDesc.length < 2) {
      setError('Informe uma descrição válida (mínimo 2 caracteres).');
      return;
    }

    const amountCents = parseBRLToCents(amount);
    if (amountCents <= 0) {
      setError('Informe um valor maior que R$ 0,00.');
      return;
    }

    if (!date) {
      setError('Selecione a data da movimentação.');
      return;
    }

    const payload: Omit<Transaction, 'id' | 'createdAt'> = {
      type,
      description: trimmedDesc,
      amountCents,
      category: category || categories[0],
      date,
      recurrence,
      notes: notes.trim(),
      paymentMethod: type === 'expense' ? paymentMethod : undefined,
      expenseType: type === 'expense' ? expenseType : undefined,
    };

    if (editing) {
      updateTransaction(editing.id, payload);
    } else {
      addTransaction(payload);
    }
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? 'Editar movimentação' : 'Nova movimentação'}
      subtitle="Os cálculos financeiros utilizam precisão exata em centavos."
    >
      <form onSubmit={handleSubmit} className="space-y-3">
        <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
          <button
            type="button"
            onClick={() => handleTypeChange('expense')}
            className={`cursor-pointer rounded-lg py-2 text-sm font-semibold transition-all ${
              type === 'expense'
                ? 'bg-red-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
            }`}
          >
            Despesa
          </button>
          <button
            type="button"
            onClick={() => handleTypeChange('income')}
            className={`cursor-pointer rounded-lg py-2 text-sm font-semibold transition-all ${
              type === 'income'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
            }`}
          >
            Receita
          </button>
        </div>

        <Input
          label="Descrição"
          placeholder={type === 'income' ? 'Ex: Salário mensal, Projeto Freelance' : 'Ex: Supermercado, Aluguel, Streaming'}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          required
        />

        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            label="Valor (R$)"
            placeholder="0,00"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            required
          />
          <Input
            label={type === 'income' ? 'Data de recebimento' : 'Data'}
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            required
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Select
            label="Categoria"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </Select>

          <Select
            label="Recorrência"
            value={recurrence}
            onChange={(e) => setRecurrence(e.target.value as RecurrenceType)}
          >
            {Object.entries(RECURRENCE_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </Select>
        </div>

        {(recurrence === 'mensal' || recurrence === 'anual') && (
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Lançamentos {recurrence === 'mensal' ? 'mensais' : 'anuais'} passam a contar
            automaticamente nos meses seguintes a partir da data informada.
          </p>
        )}

        {type === 'expense' && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Select
              label="Forma de pagamento"
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
            >
              {Object.entries(PAYMENT_METHOD_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </Select>

            <Select
              label="Tipo de despesa"
              value={expenseType}
              onChange={(e) => setExpenseType(e.target.value as ExpenseKind)}
            >
              <option value="fixa">Fixa (recorrente / essencial)</option>
              <option value="variavel">Variável (flexível)</option>
            </Select>
          </div>
        )}

        {type === 'expense' && paymentMethod === 'cartao_credito' && (
          <div className="rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-xs text-blue-800 dark:border-blue-900/50 dark:bg-blue-950/40 dark:text-blue-200">
            Dica: para compras parceladas com controle de fatura e limite, prefira lançar direto no
            módulo <strong>Cartões e parcelas</strong> para evitar duplicidade.
          </div>
        )}

        <div className="space-y-1.5">
          <label className="block text-xs font-semibold tracking-wide text-slate-600 dark:text-slate-300">
            Observações (opcional)
          </label>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Detalhes adicionais sobre este lançamento..."
            className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
        </div>

        {error && (
          <p className="rounded-xl bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:bg-red-950/40 dark:text-red-300">
            {error}
          </p>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" variant={type === 'income' ? 'success' : 'primary'}>
            {editing ? 'Salvar alterações' : type === 'income' ? 'Cadastrar receita' : 'Cadastrar despesa'}
          </Button>
        </div>
      </form>
    </Modal>
  );
};
