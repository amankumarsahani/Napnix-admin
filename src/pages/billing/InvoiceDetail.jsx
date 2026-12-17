import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { billingAPI, clientsAPI } from '../../api';
import { Badge, Button, Dialog, Field, Input, PageHeader, Panel, QueryState, Select, Textarea } from '../../components/ui';
import { fmtDate } from '../tenants/detail/helpers';
import { inr, istToday, statusTone } from './format';
import { billingError, fieldError } from './billingToast';
import InvoiceEditor from './InvoiceEditor';
import RecordPaymentDialog from './RecordPaymentDialog';

const humanize = s => s.replace(/_/g, ' ').replace(/^\w/, c => c.toUpperCase());

export default function InvoiceDetail() {
    const { id } = useParams();
    const query = useQuery({ queryKey: ['invoice', id], queryFn: () => billingAPI.getInvoice(id), staleTime: 2 * 60 * 1000 });
    return (
        <QueryState query={query}>
            {inv => (inv.status === 'draft' ? (
                <>
                    <PageHeader title={`Draft #${inv.id}`} description="Not issued yet. Totals and tax are fixed when you issue it." back={{ to: '/billing/invoices', label: 'Invoices' }} />
                    {/* keyed on updated_at: a refetch after save resets the form to what the server stored */}
                    <InvoiceEditor key={`${inv.id}-${inv.updated_at}`} invoice={inv} />
                </>
            ) : <IssuedInvoice inv={inv} />)}
        </QueryState>
    );
}

function IssuedInvoice({ inv }) {
    const qc = useQueryClient();
    const [creditOpen, setCreditOpen] = useState(false);
    const [voidOpen, setVoidOpen] = useState(false);
    const [payOpen, setPayOpen] = useState(false);
    const [applyOpen, setApplyOpen] = useState(false);
    const open = ['issued', 'partially_paid'].includes(inv.status);
    const refresh = () => { qc.invalidateQueries({ queryKey: ['invoice', String(inv.id)] }); qc.invalidateQueries({ queryKey: ['invoices'] }); };
    // same key as the client statement, so both show one credit figure
    const statement = useQuery({
        queryKey: ['billing', 'statement', inv.client_id],
        queryFn: () => clientsAPI.getStatement(inv.client_id),
        staleTime: 2 * 60 * 1000,
        enabled: open,
    });
    const credit = statement.data?.credit || 0;

    const send = useMutation({
        mutationFn: () => billingAPI.sendInvoice(inv.id),
        onSuccess: r => { refresh(); if (r.send_error) toast.error(r.send_error); else toast.success('Invoice sent'); },
        onError: e => billingError(e, 'Could not send invoice'),
    });
    const copy = useMutation({
        mutationFn: async () => { const r = await billingAPI.paymentLink(inv.id); await navigator.clipboard.writeText(r.payment_link_url); },
        onSuccess: () => { refresh(); toast.success('Payment link copied'); },
        onError: e => billingError(e, 'Could not create payment link'),
    });
    const pdf = useMutation({
        mutationFn: target => billingAPI.openInvoicePdf(inv.id, target),
        onError: e => billingError(e, 'Could not open PDF'),
    });

    const b = inv.bill_to || {};
    return (
        <>
            <PageHeader
                title={inv.number}
                back={{ to: '/billing/invoices', label: 'Invoices' }}
                description={`${inv.is_tax_invoice ? 'Tax invoice' : 'Invoice'} for ${b.name || 'customer'}`}
                actions={
                    <>
                        {open && <Button loading={send.isPending} onClick={() => send.mutate()}>Send</Button>}
                        {open && <Button loading={copy.isPending} onClick={() => copy.mutate()}>Copy link</Button>}
                        {open && <Button variant="primary" onClick={() => setPayOpen(true)}>Record payment</Button>}
                        {open && credit > 0 && <Button onClick={() => setApplyOpen(true)}>Apply credit</Button>}
                        {open && <Button onClick={() => setCreditOpen(true)}>Credit note</Button>}
                        {inv.status !== 'void' && <Button variant="danger" onClick={() => setVoidOpen(true)}>Void</Button>}
                        <Button loading={pdf.isPending} onClick={() => pdf.mutate(window.open('', '_blank'))}>Download PDF</Button>
                    </>
                }
            >
                <div className="mt-2 flex flex-wrap items-center gap-2">
                    <Badge tone={statusTone(inv.status)}>{humanize(inv.status)}</Badge>
                    {inv.overdue && <Badge tone="danger">Overdue</Badge>}
                    {inv.sent_at && <span className="text-xs text-fg-subtle">Sent {fmtDate(inv.sent_at)}</span>}
                    {inv.send_error && <span role="alert" className="text-xs text-danger">{inv.send_error}</span>}
                    {inv.status === 'void' && inv.void_reason && <span className="text-xs text-fg-subtle">Void reason: {inv.void_reason}</span>}
                </div>
            </PageHeader>

            <div className="space-y-4">
                <Panel title="Details">
                    <dl className="grid gap-4 text-sm sm:grid-cols-4">
                        <Item label="Customer">{b.name}{b.email && <span className="block text-fg-muted">{b.email}</span>}</Item>
                        <Item label="Invoice date">{fmtDate(inv.invoice_date)}</Item>
                        <Item label="Due date">{fmtDate(inv.due_date)}</Item>
                        <Item label="Period">{inv.period_start ? `${fmtDate(inv.period_start)} to ${fmtDate(inv.period_end)}` : null}</Item>
                    </dl>
                    {inv.notes && <p className="mt-4 whitespace-pre-line text-sm text-fg-muted">{inv.notes}</p>}
                </Panel>

                <Panel title="Lines" flush>
                    <table className="w-full text-sm">
                        <thead className="bg-surface-2 text-xs text-fg-muted">
                            <tr><th className="h-9 px-4 text-left font-medium">Description</th><th className="px-4 text-right font-medium">Qty</th><th className="px-4 text-right font-medium">Rate</th><th className="px-4 text-right font-medium">Tax %</th><th className="px-4 text-right font-medium">Amount</th></tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                            {inv.lines.map(l => (
                                <tr key={l.id}>
                                    <td className="px-4 py-2">{l.description}</td>
                                    <td className="px-4 text-right font-mono tabular-nums">{l.quantity}</td>
                                    <td className="px-4 text-right font-mono tabular-nums">{inr(l.rate)}</td>
                                    <td className="px-4 text-right font-mono tabular-nums">{l.tax_rate}</td>
                                    <td className="px-4 text-right font-mono tabular-nums">{inr(l.amount)}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    <dl className="ml-auto w-full max-w-xs space-y-1 border-t border-border p-4 text-sm">
                        <Total label="Subtotal" value={inv.subtotal} />
                        {inv.cgst > 0 && <Total label="CGST" value={inv.cgst} />}
                        {inv.sgst > 0 && <Total label="SGST" value={inv.sgst} />}
                        {inv.igst > 0 && <Total label="IGST" value={inv.igst} />}
                        <Total label="Total" value={inv.total} strong />
                        <Total label="Paid" value={inv.amount_paid} />
                        <Total label="Credited" value={inv.amount_credited} />
                        <Total label="Balance" value={inv.balance} strong />
                    </dl>
                </Panel>

                {inv.allocations.length > 0 && (
                    <Panel title="Payments" flush>
                        <ul className="divide-y divide-border text-sm">
                            {inv.allocations.map(a => (
                                <li key={a.id} className="flex justify-between px-4 py-2">
                                    <span>{fmtDate(a.received_on)} · {humanize(a.method || '')}{a.reference && <span className="text-fg-muted"> · {a.reference}</span>}</span>
                                    <span className="font-mono tabular-nums">{inr(a.amount)}</span>
                                </li>
                            ))}
                        </ul>
                    </Panel>
                )}
                {inv.credit_notes.length > 0 && (
                    <Panel title="Credit notes" flush>
                        <ul className="divide-y divide-border text-sm">
                            {inv.credit_notes.map(n => (
                                <li key={n.id} className="flex justify-between px-4 py-2">
                                    <span><span className="font-mono">{n.number}</span> · {fmtDate(n.note_date)}{n.reason && <span className="text-fg-muted"> · {n.reason}</span>}</span>
                                    <span className="font-mono tabular-nums">{inr(n.total)}</span>
                                </li>
                            ))}
                        </ul>
                    </Panel>
                )}
            </div>

            <RecordPaymentDialog open={payOpen} clientId={inv.client_id} invoiceId={inv.id} onClose={() => setPayOpen(false)} />
            <ApplyCreditDialog open={applyOpen} onClose={() => setApplyOpen(false)} inv={inv} credit={credit} onDone={refresh} />
            <CreditNoteDialog open={creditOpen} onClose={() => setCreditOpen(false)} inv={inv} onDone={refresh} />
            <VoidDialog open={voidOpen} onClose={() => setVoidOpen(false)} inv={inv} onDone={refresh} />
        </>
    );
}

const Item = ({ label, children }) => (
    <div><dt className="text-xs text-fg-muted">{label}</dt><dd className="mt-0.5 text-fg">{children || '-'}</dd></div>
);
const Total = ({ label, value, strong }) => (
    <div className={`flex justify-between ${strong ? 'font-semibold text-fg' : 'text-fg-muted'}`}>
        <dt>{label}</dt><dd className="font-mono tabular-nums">{inr(value)}</dd>
    </div>
);

function ApplyCreditDialog({ open, onClose, inv, credit, onDone }) {
    return <Dialog open={open} onClose={onClose} title="Apply customer credit" size="sm">{open && <ApplyCreditForm inv={inv} credit={credit} onClose={onClose} onDone={onDone} />}</Dialog>;
}

/** Use money already received (a receipt with credit left) to pay this invoice. */
function ApplyCreditForm({ inv, credit, onClose, onDone }) {
    const qc = useQueryClient();
    const receiptsQuery = useQuery({
        queryKey: ['billing', 'receipts', { client_id: inv.client_id }],
        queryFn: () => billingAPI.listReceipts({ client_id: inv.client_id }),
        staleTime: 2 * 60 * 1000,
    });
    const receipts = (receiptsQuery.data?.data || []).filter(r => r.unallocated > 0);
    const [picked, setPicked] = useState(null);
    const receipt = receipts.find(r => r.id === picked) || receipts[0];
    const max = receipt ? Math.min(credit, inv.balance, receipt.unallocated) : 0;
    const [amount, setAmount] = useState(null); // null = not typed yet, show the max
    const value = amount ?? (max ? String(max) : '');
    const [errors, setErrors] = useState({});
    const n = Number(value);
    const valid = /^\d+(\.\d{1,2})?$/.test(value.trim()) && n > 0 && n <= max;
    const apply = useMutation({
        mutationFn: () => billingAPI.allocateCredit(receipt.id, { invoice_id: inv.id, amount: value.trim() }),
        onSuccess: () => { qc.invalidateQueries({ queryKey: ['billing'] }); onDone(); onClose(); toast.success('Credit applied'); },
        onError: e => { const f = fieldError(e); setErrors(f); if (!Object.keys(f).length) billingError(e, 'Could not apply the credit'); },
    });
    if (receiptsQuery.isLoading) return <p className="text-sm text-fg-muted">Loading payments…</p>;
    if (!receipt) return <p className="text-sm text-fg-muted">No payment with credit left was found for this customer.</p>;
    return (
        <form onSubmit={e => { e.preventDefault(); if (valid) apply.mutate(); }} className="space-y-4">
            <p className="text-sm text-fg-muted">Customer credit: <span className="font-mono tabular-nums text-fg">{inr(credit)}</span></p>
            <Field label="Receipt">
                <Select value={receipt.id} onChange={e => { setPicked(Number(e.target.value)); setAmount(null); }}>
                    {receipts.map(r => (
                        <option key={r.id} value={r.id}>
                            {fmtDate(r.received_on)} · {r.reference || humanize(r.method || '')} · {inr(r.unallocated)} left
                        </option>
                    ))}
                </Select>
            </Field>
            <Field label="Amount" required error={errors.amount} hint={`Up to ${inr(max)}`}>
                <Input inputMode="decimal" value={value} required onChange={e => { setAmount(e.target.value); setErrors({}); }} />
            </Field>
            <div className="flex justify-end gap-2">
                <Button onClick={onClose} disabled={apply.isPending}>Cancel</Button>
                <Button type="submit" variant="primary" loading={apply.isPending} disabled={!valid}>Apply</Button>
            </div>
        </form>
    );
}

function CreditNoteDialog({ open, onClose, inv, onDone }) {
    // mounted only while open, so each opening starts a fresh form
    return <Dialog open={open} onClose={onClose} title="Issue credit note" size="sm">{open && <CreditNoteForm inv={inv} onClose={onClose} onDone={onDone} />}</Dialog>;
}

function CreditNoteForm({ inv, onClose, onDone }) {
    const [form, setForm] = useState({ date: istToday(), amount: '', reason: '' });
    const [errors, setErrors] = useState({});
    const set = (k, v) => { setForm(f => ({ ...f, [k]: v })); setErrors(e => ({ ...e, [k]: undefined })); };
    const create = useMutation({
        mutationFn: () => billingAPI.creditNote(inv.id, { date: form.date, amount: form.amount, reason: form.reason || null }),
        onSuccess: n => { onDone(); onClose(); toast.success(`Credit note ${n.number} issued`); },
        onError: e => { const f = fieldError(e); setErrors(f); if (!Object.keys(f).length) billingError(e, 'Could not issue credit note'); },
    });
    return (
        <form onSubmit={e => { e.preventDefault(); create.mutate(); }} className="space-y-4">
            <Field label="Date" required error={errors.date}><Input type="date" value={form.date} required onChange={e => set('date', e.target.value)} /></Field>
            <Field label="Amount" required error={errors.amount} hint={`Up to the balance, ${inr(inv.balance)}`}>
                <Input inputMode="decimal" value={form.amount} required onChange={e => set('amount', e.target.value)} />
            </Field>
            <Field label="Reason" error={errors.reason}><Textarea rows={3} value={form.reason} onChange={e => set('reason', e.target.value)} /></Field>
            <div className="flex justify-end gap-2">
                <Button onClick={onClose} disabled={create.isPending}>Cancel</Button>
                <Button type="submit" variant="primary" loading={create.isPending}>Issue credit note</Button>
            </div>
        </form>
    );
}

function VoidDialog({ open, onClose, inv, onDone }) {
    return <Dialog open={open} onClose={onClose} title={`Void ${inv.number}?`} size="sm">{open && <VoidForm inv={inv} onClose={onClose} onDone={onDone} />}</Dialog>;
}

function VoidForm({ inv, onClose, onDone }) {
    const [reason, setReason] = useState('');
    const [error, setError] = useState();
    const doVoid = useMutation({
        mutationFn: () => billingAPI.voidInvoice(inv.id, { reason }),
        onSuccess: () => { onDone(); onClose(); toast.success('Invoice voided'); },
        onError: e => { const f = fieldError(e); setError(f.reason); if (!f.reason) billingError(e, 'Could not void invoice'); },
    });
    return (
        <form onSubmit={e => { e.preventDefault(); doVoid.mutate(); }} className="space-y-4">
            <p className="text-sm text-fg-muted">The invoice number stays on record but the balance becomes zero. This cannot be undone.</p>
            <Field label="Reason" required error={error}><Textarea rows={3} value={reason} required onChange={e => { setReason(e.target.value); setError(undefined); }} /></Field>
            <div className="flex justify-end gap-2">
                <Button onClick={onClose} disabled={doVoid.isPending}>Cancel</Button>
                <Button type="submit" variant="danger" loading={doVoid.isPending} disabled={!reason.trim()}>Void invoice</Button>
            </div>
        </form>
    );
}
