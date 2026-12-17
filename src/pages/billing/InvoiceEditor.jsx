import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { FiPlus, FiTrash2 } from '../../components/icons/FeatherIcons';
import { billingAPI } from '../../api';
import { Button, ConfirmDialog, Field, IconButton, Input, PageHeader, Panel, Select, Textarea } from '../../components/ui';
import CustomerSelect from '../../components/billing/CustomerSelect';
import { addDays, inr, istToday } from './format';
import { billingError, fieldError } from './billingToast';

const REVENUE_LINES = [
    ['other', 'Other'], ['crm_subscription', 'CRM subscription'], ['ads_management', 'Ads management'], ['web_services', 'Web services'],
];

let seq = 0;
const blankLine = () => ({ key: ++seq, description: '', revenue_line: 'other', quantity: '1', rate: '' });
const fromInvoice = inv => ({
    client_id: inv.client_id, invoice_date: inv.invoice_date || '', due_date: inv.due_date || '',
    period_start: inv.period_start || '', period_end: inv.period_end || '', notes: inv.notes || '',
    lines: inv.lines.map(l => ({ key: ++seq, description: l.description, revenue_line: l.revenue_line, quantity: String(l.quantity), rate: String(l.rate), tax_rate: l.tax_rate })),
});

const lineAmount = l => (Number(l.quantity) || 0) * (Number(l.rate) || 0);

/**
 * Draft invoice form. No `invoice` prop = new invoice; with one = edit that draft (PATCH needs the whole body).
 * Tax is computed by the backend at issue, so the total here is quantity x rate only.
 */
export default function InvoiceEditor({ invoice }) {
    const navigate = useNavigate();
    const [params] = useSearchParams();
    const qc = useQueryClient();
    const { data: settings } = useQuery({ queryKey: ['billing', 'settings'], queryFn: billingAPI.getSettings, staleTime: 2 * 60 * 1000 });
    const hasGstin = !!settings?.gstin;

    const [form, setForm] = useState(() => {
        if (invoice) return fromInvoice(invoice);
        const day = istToday();
        return { client_id: Number(params.get('client_id')) || null, invoice_date: day, due_date: addDays(day, 7), period_start: '', period_end: '', notes: '', lines: [blankLine()] };
    });
    const [dueTouched, setDueTouched] = useState(!!invoice);
    const [errors, setErrors] = useState({});
    const [confirmDelete, setConfirmDelete] = useState(false);

    const set = (k, v) => { setForm(f => ({ ...f, [k]: v })); setErrors(e => ({ ...e, [k]: undefined })); };
    const setLine = (key, k, v) => {
        setForm(f => ({ ...f, lines: f.lines.map(l => (l.key === key ? { ...l, [k]: v } : l)) }));
        setErrors({});
    };
    const total = Math.round(form.lines.reduce((s, l) => s + lineAmount(l), 0) * 100) / 100;

    const body = () => ({
        client_id: form.client_id, invoice_date: form.invoice_date, due_date: form.due_date,
        period_start: form.period_start || null, period_end: form.period_end || null, notes: form.notes || null,
        lines: form.lines.map(l => ({ ...l, key: undefined })),
    });
    const onError = err => { setErrors(fieldError(err)); billingError(err, 'Could not save invoice'); };
    const refresh = id => { qc.invalidateQueries({ queryKey: ['invoices'] }); if (id) qc.invalidateQueries({ queryKey: ['invoice', String(id)] }); };

    const save = useMutation({
        mutationFn: () => (invoice ? billingAPI.updateInvoice(invoice.id, body()) : billingAPI.createInvoice(body())),
        onSuccess: inv => {
            refresh(inv.id);
            toast.success('Draft saved');
            if (!invoice) navigate(`/billing/invoices/${inv.id}`);
        },
        onError,
    });
    const issue = useMutation({
        // save first so the issued invoice carries what is on screen
        mutationFn: async () => { await billingAPI.updateInvoice(invoice.id, body()); return billingAPI.issueInvoice(invoice.id); },
        onSuccess: inv => { refresh(invoice.id); toast.success(`Issued ${inv.number}`); },
        onError,
    });
    const remove = useMutation({
        mutationFn: () => billingAPI.deleteInvoice(invoice.id),
        onSuccess: () => { refresh(); toast.success('Draft deleted'); navigate('/billing/invoices'); },
        onError: err => billingError(err, 'Could not delete draft'),
    });
    const busy = save.isPending || issue.isPending;

    return (
        <>
            {!invoice && <PageHeader title="New invoice" back={{ to: '/billing/invoices', label: 'Invoices' }} />}
            <form onSubmit={e => { e.preventDefault(); save.mutate(); }} className="space-y-4">
                <Panel title="Details">
                    <div className="grid gap-4 sm:grid-cols-2">
                        <Field label="Customer" required error={errors.client_id} className="sm:col-span-2">
                            <CustomerSelect value={form.client_id} onChange={id => set('client_id', id)} required />
                        </Field>
                        <Field label="Invoice date" required error={errors.invoice_date}>
                            <Input type="date" value={form.invoice_date} required onChange={e => {
                                const v = e.target.value;
                                setForm(f => ({ ...f, invoice_date: v, due_date: dueTouched || !v ? f.due_date : addDays(v, settings?.default_due_days ?? 7) }));
                            }} />
                        </Field>
                        <Field label="Due date" required error={errors.due_date}>
                            <Input type="date" value={form.due_date} required onChange={e => { setDueTouched(true); set('due_date', e.target.value); }} />
                        </Field>
                        <Field label="Period start" error={errors.period_start}>
                            <Input type="date" value={form.period_start} onChange={e => set('period_start', e.target.value)} />
                        </Field>
                        <Field label="Period end" error={errors.period_end}>
                            <Input type="date" value={form.period_end} onChange={e => set('period_end', e.target.value)} />
                        </Field>
                    </div>
                </Panel>

                <Panel title="Lines" actions={<Button size="sm" onClick={() => setForm(f => ({ ...f, lines: [...f.lines, blankLine()] }))}><FiPlus aria-hidden="true" className="size-3.5" />Add line</Button>}>
                    <div className="space-y-3">
                        {errors.lines && <p role="alert" className="text-xs text-danger">{errors.lines}</p>}
                        {form.lines.map((l, i) => {
                            const n = i + 1, err = k => errors[`lines.${i}.${k}`];
                            return (
                                <div key={l.key} className="grid gap-2 sm:grid-cols-[1fr_11rem_6rem_8rem_8rem_auto] sm:items-start">
                                    <Field error={err('description')}><Input aria-label={`Line ${n} description`} placeholder="Description" value={l.description} onChange={e => setLine(l.key, 'description', e.target.value)} /></Field>
                                    <Field error={err('revenue_line')}>
                                        <Select aria-label={`Line ${n} revenue line`} value={l.revenue_line} onChange={e => setLine(l.key, 'revenue_line', e.target.value)}>
                                            {REVENUE_LINES.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
                                        </Select>
                                    </Field>
                                    <Field error={err('quantity')}><Input aria-label={`Line ${n} quantity`} inputMode="decimal" value={l.quantity} onChange={e => setLine(l.key, 'quantity', e.target.value)} /></Field>
                                    <Field error={err('rate') || err('tax_rate')}><Input aria-label={`Line ${n} rate`} inputMode="decimal" placeholder="Rate" value={l.rate} onChange={e => setLine(l.key, 'rate', e.target.value)} /></Field>
                                    <p className="h-9 flex items-center justify-end font-mono tabular-nums text-sm text-fg-muted">{inr(lineAmount(l))}</p>
                                    <IconButton label={`Remove line ${n}`} variant="danger" disabled={form.lines.length === 1} onClick={() => setForm(f => ({ ...f, lines: f.lines.filter(x => x.key !== l.key) }))}><FiTrash2 className="size-4" /></IconButton>
                                </div>
                            );
                        })}
                    </div>
                    <div className="mt-4 flex items-center justify-end gap-6 border-t border-border pt-3">
                        <span className="text-sm text-fg-muted">{hasGstin ? 'Total (before tax)' : 'Total'}</span>
                        <span data-testid="invoice-total" className="font-mono tabular-nums text-lg font-semibold text-fg">{inr(total)}</span>
                    </div>
                    {hasGstin && <p className="mt-1 text-right text-xs text-fg-subtle">GST is added when the invoice is issued.</p>}
                </Panel>

                <Panel title="Notes">
                    <Field error={errors.notes}><Textarea aria-label="Notes" rows={3} value={form.notes} onChange={e => set('notes', e.target.value)} /></Field>
                </Panel>

                <div className="flex flex-wrap justify-end gap-2">
                    {invoice && <Button variant="danger" onClick={() => setConfirmDelete(true)} disabled={busy}>Delete draft</Button>}
                    <Button type="submit" disabled={!form.client_id || issue.isPending} loading={save.isPending}>Save draft</Button>
                    {invoice && <Button variant="primary" disabled={!form.client_id || save.isPending} loading={issue.isPending} onClick={() => issue.mutate()}>Issue invoice</Button>}
                </div>
            </form>
            <ConfirmDialog open={confirmDelete} onClose={() => setConfirmDelete(false)} onConfirm={() => remove.mutate()} loading={remove.isPending}
                title="Delete this draft?" message="The draft is removed for good. Issued invoices cannot be deleted." confirmText="Delete" />
        </>
    );
}
