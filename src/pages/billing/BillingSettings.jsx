import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { billingAPI } from '../../api';
import { Button, Checkbox, Field, Input, PageHeader, Panel, QueryState, Textarea } from '../../components/ui';
import { billingError, fieldError } from './billingToast';

export default function BillingSettings() {
    const query = useQuery({ queryKey: ['billing', 'settings'], queryFn: billingAPI.getSettings, staleTime: 2 * 60 * 1000 });
    return (
        <>
            <PageHeader title="Billing settings" description="Your business details, printed on every invoice." />
            <QueryState query={query} isEmpty={() => false}>
                {saved => <SettingsForm saved={saved} />}
            </QueryState>
        </>
    );
}

function SettingsForm({ saved }) {
    const qc = useQueryClient();
    const [form, setForm] = useState({ ...saved });
    const [errors, setErrors] = useState({});
    const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
    const text = k => ({ value: form[k] ?? '', onChange: e => set(k, e.target.value) });

    const save = useMutation({
        mutationFn: () => billingAPI.saveSettings({ ...form, gstin: String(form.gstin || '').trim().toUpperCase() }),
        onSuccess: data => { qc.setQueryData(['billing', 'settings'], data); setForm({ ...data }); setErrors({}); toast.success('Billing settings saved'); },
        onError: e => { const fe = fieldError(e); if (Object.keys(fe).length) setErrors(fe); else billingError(e, 'Could not save settings'); },
    });
    const gstin = String(form.gstin || '').trim().toUpperCase();
    const gstinChanged = gstin !== '' && gstin !== (saved.gstin || '');

    return (
        <form onSubmit={e => { e.preventDefault(); setErrors({}); save.mutate(); }}>
            <Panel title="Business">
                <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Legal name" error={errors.legal_name}><Input {...text('legal_name')} /></Field>
                    <Field label="PAN" error={errors.pan}><Input {...text('pan')} /></Field>
                    <Field label="Address" error={errors.address} className="sm:col-span-2"><Textarea rows={3} {...text('address')} /></Field>
                    <Field label="State" error={errors.state}><Input {...text('state')} /></Field>
                    <Field label="State code" error={errors.state_code} hint="2-digit GST state code, e.g. 07 for Delhi."><Input inputMode="numeric" maxLength={2} {...text('state_code')} /></Field>
                    <Field label="GSTIN" error={errors.gstin} hint="Leave empty if you are not GST registered." className="sm:col-span-2">
                        <Input maxLength={15} {...text('gstin')} />
                    </Field>
                    {gstinChanged && (
                        <p role="status" className="sm:col-span-2 rounded-sm border border-border bg-surface-2 px-3 py-2 text-sm text-fg">
                            From now, new invoices add 18% GST on top of each charge.
                        </p>
                    )}
                </div>
            </Panel>
            <Panel title="Payment details" className="mt-4">
                <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Bank details" error={errors.bank_details} className="sm:col-span-2"><Textarea rows={3} {...text('bank_details')} /></Field>
                    <Field label="UPI ID" error={errors.upi_id}><Input {...text('upi_id')} /></Field>
                </div>
            </Panel>
            <Panel title="Invoice defaults" className="mt-4">
                <div className="grid gap-4 sm:grid-cols-3">
                    <Field label="Invoice prefix" error={errors.invoice_prefix} hint="e.g. NPX gives NPX/26-27/0001."><Input maxLength={10} {...text('invoice_prefix')} /></Field>
                    <Field label="Default due days" error={errors.default_due_days}><Input inputMode="numeric" {...text('default_due_days')} /></Field>
                    <Field label="Default tax rate (%)" error={errors.default_tax_rate}><Input inputMode="decimal" {...text('default_tax_rate')} /></Field>
                    <div className="sm:col-span-3">
                        <Checkbox label="Send automatic payment reminders" checked={!!form.auto_reminder} onChange={e => set('auto_reminder', e.target.checked)} />
                        {errors.auto_reminder && <p className="mt-1 text-xs text-danger">{errors.auto_reminder}</p>}
                    </div>
                </div>
            </Panel>
            <div className="mt-4 flex justify-end"><Button type="submit" variant="primary" loading={save.isPending}>Save settings</Button></div>
        </form>
    );
}
