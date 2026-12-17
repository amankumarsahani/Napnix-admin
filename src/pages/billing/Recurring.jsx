import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { FiPlus } from '../../components/icons/FeatherIcons';
import { billingAPI, clientsAPI } from '../../api';
import CustomerSelect from '../../components/billing/CustomerSelect';
import { Button, DataTable, Dialog, EmptyState, Field, Input, PageHeader, Panel, Select, Switch } from '../../components/ui';
import { inr, istToday } from './format';
import { billingError, fieldError } from './billingToast';

const LINES = { crm_subscription: 'CRM subscription', ads_management: 'Ads management', web_services: 'Web services', other: 'Other' };
const CYCLES = ['monthly', 'quarterly', 'yearly'];
const TIMINGS = ['advance', 'arrears'];
const cap = s => s.replace(/^\w/, c => c.toUpperCase());

export default function Recurring() {
    const qc = useQueryClient();
    const [creating, setCreating] = useState(false);
    const query = useQuery({ queryKey: ['billing', 'charges'], queryFn: () => billingAPI.listCharges(), staleTime: 2 * 60 * 1000 });
    // same key and fetch as CustomerSelect, so the cache is shared
    const { data: clients = [] } = useQuery({
        queryKey: ['clients'],
        queryFn: async () => { const d = await clientsAPI.getAll({ limit: 1000 }); return Array.isArray(d) ? d : d.clients || []; },
        staleTime: 2 * 60 * 1000,
    });
    const names = new Map(clients.map(c => [c.id, c.name || c.company]));

    const rows = query.data || [];
    const refresh = () => qc.invalidateQueries({ queryKey: ['billing', 'charges'] });

    const columns = [
        { key: 'customer', header: 'Customer', render: r => names.get(r.client_id) || `#${r.client_id}` },
        { key: 'description', header: 'Description' },
        { key: 'revenue_line', header: 'Line', render: r => LINES[r.revenue_line] || r.revenue_line },
        { key: 'amount', header: 'Amount', align: 'right', render: r => <ChargeEdit charge={r} field="amount" onSaved={refresh} /> },
        { key: 'cycle', header: 'Cycle', render: r => <ChargeEdit charge={r} field="cycle" options={CYCLES} onSaved={refresh} /> },
        { key: 'timing', header: 'Timing', render: r => <ChargeEdit charge={r} field="timing" options={TIMINGS} onSaved={refresh} /> },
        { key: 'next_invoice_date', header: 'Next invoice', render: r => <ChargeEdit charge={r} field="next_invoice_date" onSaved={refresh} /> },
        { key: 'active', header: 'Active', render: r => <ActiveSwitch charge={r} onSaved={refresh} /> },
    ];

    return (
        <>
            <PageHeader
                title="Recurring charges"
                description="Charges that become draft invoices on their next invoice date."
                actions={<Button variant="primary" onClick={() => setCreating(true)}><FiPlus aria-hidden="true" className="size-4" />New charge</Button>}
            />
            <Panel flush>
                <DataTable
                    caption="Recurring charges"
                    columns={columns}
                    rows={rows}
                    loading={query.isLoading}
                    error={query.error}
                    onRetry={query.refetch}
                    empty={<EmptyState title="No recurring charges" description="Add one and it will be invoiced on its next invoice date." />}
                />
            </Panel>
            <Dialog open={creating} onClose={() => setCreating(false)} title="New recurring charge" size="lg">
                {creating && <NewChargeForm onClose={() => setCreating(false)} onSaved={refresh} />}
            </Dialog>
        </>
    );
}

// One field of one row: shows the value, click to edit, Enter/blur-away saves with PATCH, Escape cancels.
export function ChargeEdit({ charge, field, options, onSaved }) {
    const [value, setValue] = useState(null); // null = not editing
    const [error, setError] = useState('');
    const save = useMutation({
        mutationFn: v => billingAPI.updateCharge(charge.id, { [field]: v }),
        onSuccess: () => { setValue(null); setError(''); onSaved(); toast.success('Charge saved'); },
        onError: e => { const fe = fieldError(e)[field]; if (fe) setError(fe); else { billingError(e, 'Could not save charge'); setValue(null); } },
    });
    const shown = field === 'amount' ? inr(charge.amount) : options ? cap(charge[field]) : charge[field];
    if (value === null) {
        return <button type="button" className="text-left hover:underline" onClick={() => { setError(''); setValue(String(charge[field])); }} aria-label={`Edit ${field.replace(/_/g, ' ')}`}>{shown}</button>;
    }
    const commit = () => { if (value.trim() === String(charge[field]) || !value.trim()) { setValue(null); return; } save.mutate(value.trim()); };
    const common = { 'aria-label': field.replace(/_/g, ' '), 'aria-invalid': !!error || undefined, autoFocus: true, disabled: save.isPending };
    return (
        <div>
            {options ? (
                <Select {...common} className="w-32" value={value} onChange={e => save.mutate(e.target.value)} onBlur={() => !save.isPending && setValue(null)}>
                    {options.map(o => <option key={o} value={o}>{cap(o)}</option>)}
                </Select>
            ) : (
                <Input
                    {...common}
                    className="w-36"
                    type={field === 'next_invoice_date' ? 'date' : 'text'}
                    inputMode={field === 'amount' ? 'decimal' : undefined}
                    value={value}
                    onChange={e => setValue(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter') commit(); else if (e.key === 'Escape') { setValue(null); setError(''); } }}
                    onBlur={commit}
                />
            )}
            {error && <p role="alert" className="mt-1 text-xs text-danger">{error}</p>}
        </div>
    );
}

export function ActiveSwitch({ charge, onSaved }) {
    const save = useMutation({
        mutationFn: active => billingAPI.updateCharge(charge.id, { active }),
        onSuccess: () => { onSaved(); },
        onError: e => billingError(e, 'Could not update charge'),
    });
    return <Switch checked={charge.active} disabled={save.isPending} onChange={save.mutate} label={`${charge.description} active`} hideLabel />;
}

function NewChargeForm({ onClose, onSaved }) {
    const [clientId, setClientId] = useState(null);
    const [form, setForm] = useState({ description: '', revenue_line: 'crm_subscription', amount: '', cycle: 'monthly', timing: 'advance', next_invoice_date: istToday() });
    const [errors, setErrors] = useState({});
    const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
    const create = useMutation({
        mutationFn: () => billingAPI.createCharge({ ...form, client_id: clientId, description: form.description.trim(), amount: form.amount.trim() }),
        onSuccess: () => { onSaved(); toast.success('Charge added'); onClose(); },
        onError: e => { const fe = fieldError(e); if (Object.keys(fe).length) setErrors(fe); else billingError(e, 'Could not add charge'); },
    });
    const submit = e => { e.preventDefault(); setErrors({}); create.mutate(); };
    return (
        <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
            <Field label="Customer" required error={errors.client_id} className="sm:col-span-2"><CustomerSelect value={clientId} onChange={setClientId} required /></Field>
            <Field label="Description" required error={errors.description} className="sm:col-span-2"><Input value={form.description} onChange={e => set('description', e.target.value)} required maxLength={500} /></Field>
            <Field label="Revenue line" error={errors.revenue_line}>
                <Select value={form.revenue_line} onChange={e => { set('revenue_line', e.target.value); set('timing', e.target.value === 'crm_subscription' ? 'advance' : 'arrears'); }}>
                    {Object.entries(LINES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </Select>
            </Field>
            <Field label="Amount (₹, before GST)" required error={errors.amount}><Input inputMode="decimal" value={form.amount} onChange={e => set('amount', e.target.value)} required /></Field>
            <Field label="Cycle" error={errors.cycle}><Select value={form.cycle} onChange={e => set('cycle', e.target.value)}>{CYCLES.map(o => <option key={o} value={o}>{cap(o)}</option>)}</Select></Field>
            <Field label="Timing" error={errors.timing}><Select value={form.timing} onChange={e => set('timing', e.target.value)}>{TIMINGS.map(o => <option key={o} value={o}>{cap(o)}</option>)}</Select></Field>
            <Field label="Next invoice date" required error={errors.next_invoice_date}><Input type="date" value={form.next_invoice_date} onChange={e => set('next_invoice_date', e.target.value)} required /></Field>
            <div className="sm:col-span-2 flex justify-end gap-2">
                <Button onClick={onClose} disabled={create.isPending}>Cancel</Button>
                <Button type="submit" variant="primary" loading={create.isPending}>Add charge</Button>
            </div>
        </form>
    );
}
