import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { billingAPI } from '../../api';
import CustomerSelect from '../../components/billing/CustomerSelect';
import { Button, Dialog, Field, Input, Select, Textarea } from '../../components/ui';
import { fmtDate } from '../tenants/detail/helpers';
import { inr, istToday } from './format';
import { billingError, fieldError } from './billingToast';
import { fillAllocations, overAllocation } from './allocate';

const METHODS = [['upi', 'UPI'], ['bank_transfer', 'Bank transfer'], ['cash', 'Cash'], ['card', 'Card'], ['razorpay', 'Razorpay'], ['other', 'Other']];
const r2 = x => Math.round(x * 100) / 100;
const OPEN_STATUSES = ['issued', 'partially_paid'];

/** Open invoices of a client: issued + partially paid (the API takes one status per call), oldest first. */
async function fetchOpenInvoices(clientId) {
    const lists = await Promise.all(OPEN_STATUSES.map(status => billingAPI.listInvoices({ client_id: clientId, status })));
    return lists.flatMap(l => l.data).filter(i => i.balance > 0)
        .sort((a, b) => (a.invoice_date || '').localeCompare(b.invoice_date || '') || a.id - b.id);
}

/** Props: open, clientId?, invoiceId? (preselects that invoice's client and fills its balance first), onClose. */
export default function RecordPaymentDialog({ open, clientId, invoiceId, onClose }) {
    // mounted only while open, so the idempotency key and the form start fresh on each opening
    return <Dialog open={open} onClose={onClose} title="Record payment" size="lg">{open && <Form clientId={clientId} invoiceId={invoiceId} onClose={onClose} />}</Dialog>;
}

function Form({ clientId: initialClient, invoiceId, onClose }) {
    const qc = useQueryClient();
    const [idempotencyKey] = useState(() => crypto.randomUUID());
    const [clientId, setClientId] = useState(initialClient ?? null);
    const [form, setForm] = useState({ received_on: istToday(), method: 'upi', reference: '', notes: '' });
    const [amountText, setAmountText] = useState(null); // null = untouched: follows the preferred invoice's balance
    const [manualRows, setManualRows] = useState(null); // null = auto-fill, else the user's edited rows
    const [errors, setErrors] = useState({});
    const setF = (k, v) => { setForm(f => ({ ...f, [k]: v })); setErrors(e => ({ ...e, [k]: undefined })); };

    const invoices = useQuery({ queryKey: ['billing', 'open-invoices', clientId], queryFn: () => fetchOpenInvoices(clientId), enabled: clientId != null, staleTime: 0 });
    const list = invoices.data || [];
    const preferred = list.find(i => i.id === Number(invoiceId));
    const amount = amountText ?? (preferred ? String(preferred.balance) : '');

    // the invoice we were opened from goes first, then oldest
    const ordered = preferred ? [{ ...preferred, invoice_date: '' }, ...list.filter(i => i !== preferred)] : list;
    const { allocations: auto, credit: autoCredit } = fillAllocations(ordered, Number(amount.trim()));
    const rows = manualRows ?? auto.map(a => ({ invoiceId: a.invoiceId, amount: String(a.amount) }));
    const numeric = rows.map(r => ({ invoiceId: r.invoiceId, amount: Number(String(r.amount).trim()) || 0 }));
    const credit = manualRows ? Math.max(0, r2((Number(amount.trim()) || 0) - numeric.reduce((s, r) => s + r.amount, 0))) : autoCredit;
    const guard = overAllocation(numeric, Number(amount.trim()) || 0, list);

    const editRow = (invId, v) => {
        const base = rows.some(r => r.invoiceId === invId) ? rows : [...rows, { invoiceId: invId, amount: '' }];
        setManualRows(base.map(r => (r.invoiceId === invId ? { ...r, amount: v } : r)));
        setErrors(e => ({ ...e, allocations: undefined }));
    };

    const record = useMutation({
        mutationFn: () => billingAPI.recordReceipt({
            client_id: clientId, received_on: form.received_on, amount: amount.trim(), method: form.method,
            reference: form.reference.trim() || null, notes: form.notes.trim() || null,
            allocations: rows.filter(r => Number(String(r.amount).trim()) > 0).map(r => ({ invoice_id: r.invoiceId, amount: String(r.amount).trim() })),
            idempotency_key: idempotencyKey,
        }),
        onSuccess: () => {
            ['billing', 'invoice', 'invoices', 'expenses'].forEach(k => qc.invalidateQueries({ queryKey: [k] }));
            toast.success('Payment recorded');
            onClose();
        },
        onError: e => { const f = fieldError(e); setErrors(f); if (!Object.keys(f).length) billingError(e, 'Could not record payment'); },
    });

    const allocError = Object.entries(errors).find(([k, v]) => v && k.startsWith('allocations'))?.[1];
    const canSubmit = clientId != null && Number(amount.trim()) > 0 && !guard;

    return (
        <form onSubmit={e => { e.preventDefault(); record.mutate(); }} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Customer" required error={errors.client_id}>
                    <CustomerSelect value={clientId} required onChange={id => { setClientId(id); setManualRows(null); setErrors(e => ({ ...e, client_id: undefined })); }} />
                </Field>
                <Field label="Date received" required error={errors.received_on}><Input type="date" value={form.received_on} required onChange={e => setF('received_on', e.target.value)} /></Field>
                <Field label="Amount" required error={errors.amount}>
                    <Input inputMode="decimal" value={amount} required onChange={e => { setAmountText(e.target.value); setManualRows(null); setErrors(x => ({ ...x, amount: undefined })); }} />
                </Field>
                <Field label="Method" required error={errors.method}>
                    <Select value={form.method} onChange={e => setF('method', e.target.value)}>{METHODS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>
                </Field>
                <Field label="Reference" error={errors.reference} hint="UTR, cheque number or similar"><Input value={form.reference} onChange={e => setF('reference', e.target.value)} /></Field>
                <Field label="Notes" error={errors.notes}><Textarea rows={1} value={form.notes} onChange={e => setF('notes', e.target.value)} /></Field>
            </div>

            {clientId != null && (
                <fieldset className="rounded-md border border-border p-3">
                    <legend className="px-1 text-xs font-medium text-fg-muted">Apply to open invoices</legend>
                    {invoices.isLoading && <p className="text-sm text-fg-muted">Loading invoices</p>}
                    {invoices.error && <p role="alert" className="text-sm text-danger">Could not load invoices. Close and try again.</p>}
                    {invoices.data && list.length === 0 && <p className="text-sm text-fg-muted">No open invoices. The whole amount is kept as credit.</p>}
                    <ul className="space-y-2">
                        {list.map(i => {
                            const row = rows.find(r => r.invoiceId === i.id);
                            return (
                                <li key={i.id} className="flex items-center justify-between gap-3 text-sm">
                                    <span><span className="font-mono">{i.number}</span> <span className="text-fg-muted">· {fmtDate(i.invoice_date)} · balance {inr(i.balance)}</span></span>
                                    <Input aria-label={`Amount for ${i.number}`} inputMode="decimal" className="w-32 text-right" value={row ? row.amount : ''} onChange={e => editRow(i.id, e.target.value)} />
                                </li>
                            );
                        })}
                    </ul>
                    {list.length > 0 && <p className="mt-3 text-sm text-fg-muted">Kept as credit: <span className="font-mono tabular-nums text-fg">{inr(credit)}</span></p>}
                    {(guard || allocError) && <p role="alert" className="mt-2 text-sm text-danger">{guard || allocError}</p>}
                </fieldset>
            )}

            <div className="flex justify-end gap-2">
                <Button onClick={onClose} disabled={record.isPending}>Cancel</Button>
                <Button type="submit" variant="primary" loading={record.isPending} disabled={!canSubmit}>Record payment</Button>
            </div>
        </form>
    );
}
