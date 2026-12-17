import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { billingAPI, plansAPI, tenantsAPI } from '../../../api';
import {
    Badge, Button, ConfirmDialog, DataTable, EmptyState, Field, Input, Panel, Select, Skeleton, StatCard,
} from '../../../components/ui';
import RecordPaymentDialog from '../../billing/RecordPaymentDialog';
import { ActiveSwitch, ChargeEdit } from '../../billing/Recurring';
import { billingError, fieldError } from '../../billing/billingToast';
import { istToday, statusTone } from '../../billing/format';
import { apiError, daysUntil, fmtDate, inr } from './helpers';
import { fetchTenantSummary } from './tenantSummary';

const PAYMENT_TONE = { success: 'success', succeeded: 'success', failed: 'danger' };
const CYCLES = ['monthly', 'quarterly', 'yearly'];
const TIMINGS = ['advance', 'arrears'];

function BillingForm({ tenant, plans }) {
    const qc = useQueryClient();
    const [form, setForm] = useState(() => ({
        plan_id: tenant.plan_id ? String(tenant.plan_id) : '',
        status: tenant.status || 'trial',
        trial_ends_at: tenant.trial_ends_at ? new Date(tenant.trial_ends_at).toISOString().split('T')[0] : '',
    }));
    const set = key => e => setForm(f => ({ ...f, [key]: e.target.value }));

    const save = useMutation({
        mutationFn: () => tenantsAPI.update(tenant.id, {
            plan_id: form.plan_id ? Number(form.plan_id) : null,
            status: form.status,
            trial_ends_at: form.trial_ends_at || null,
        }),
        onSuccess: () => {
            toast.success('Billing settings updated.');
            qc.invalidateQueries({ queryKey: ['tenant', String(tenant.id)] });
            qc.invalidateQueries({ queryKey: ['tenants'] });
        },
        onError: err => toast.error(apiError(err, 'Failed to update billing settings')),
    });

    return (
        <Panel title="Edit trial and billing" description="Change the plan, tenant status or trial end. Payments never change tenant access; set the status here yourself.">
            <form onSubmit={e => { e.preventDefault(); save.mutate(); }} className="space-y-4">
                <div className="grid gap-4 md:grid-cols-3">
                    <Field label="Plan">
                        <Select value={form.plan_id} onChange={set('plan_id')}>
                            <option value="">Select plan</option>
                            {plans.map(p => <option key={p.id} value={p.id}>{p.name} · ₹{p.price_monthly}/mo</option>)}
                        </Select>
                    </Field>
                    <Field label="Tenant status">
                        <Select value={form.status} onChange={set('status')}>
                            {['trial', 'active', 'suspended', 'cancelled', 'pending'].map(s => <option key={s} value={s}>{s[0].toUpperCase() + s.slice(1)}</option>)}
                        </Select>
                    </Field>
                    <Field label="Trial ends on"><Input type="date" value={form.trial_ends_at} onChange={set('trial_ends_at')} /></Field>
                </div>
                <div className="flex justify-end"><Button variant="primary" type="submit" loading={save.isPending}>Save billing changes</Button></div>
            </form>
        </Panel>
    );
}

function ChargePanel({ summary, tenant, plan, refresh }) {
    const charge = summary.charge;
    const [setup, setSetup] = useState({ amount: plan ? String(plan.price_monthly) : '', next_invoice_date: istToday() });
    const [errors, setErrors] = useState({});
    const create = useMutation({
        mutationFn: () => billingAPI.createCharge({
            client_id: summary.client.id, tenant_id: tenant.id, description: `${plan?.name || tenant.name || tenant.slug} subscription`,
            revenue_line: 'crm_subscription', amount: setup.amount.trim(), cycle: 'monthly', timing: 'advance', next_invoice_date: setup.next_invoice_date,
        }),
        onSuccess: () => { toast.success('Recurring charge added'); refresh(); },
        onError: e => { const fe = fieldError(e); if (Object.keys(fe).length) setErrors(fe); else billingError(e, 'Could not add charge'); },
    });

    if (!charge) {
        return (
            <Panel title="Recurring charge" description="Becomes a draft invoice on the next invoice date. Drafts are never sent automatically.">
                <form onSubmit={e => { e.preventDefault(); setErrors({}); create.mutate(); }} className="grid items-end gap-4 sm:grid-cols-3">
                    <Field label="Amount per month (₹, before GST)" error={errors.amount}><Input inputMode="decimal" value={setup.amount} onChange={e => setSetup(s => ({ ...s, amount: e.target.value }))} required /></Field>
                    <Field label="First invoice date" error={errors.next_invoice_date}><Input type="date" value={setup.next_invoice_date} onChange={e => setSetup(s => ({ ...s, next_invoice_date: e.target.value }))} required /></Field>
                    <div><Button type="submit" variant="primary" loading={create.isPending}>Set up recurring charge</Button></div>
                </form>
            </Panel>
        );
    }
    const item = (label, node) => <div><p className="mb-1 text-xs text-fg-muted">{label}</p><div className="text-sm">{node}</div></div>;
    return (
        <Panel title="Recurring charge" description={`${charge.description}. Click a value to edit it.`}>
            <div className="grid gap-4 sm:grid-cols-5">
                {item('Amount', <ChargeEdit charge={charge} field="amount" onSaved={refresh} />)}
                {item('Cycle', <ChargeEdit charge={charge} field="cycle" options={CYCLES} onSaved={refresh} />)}
                {item('Timing', <ChargeEdit charge={charge} field="timing" options={TIMINGS} onSaved={refresh} />)}
                {item('Next invoice', <ChargeEdit charge={charge} field="next_invoice_date" onSaved={refresh} />)}
                {item('Active', <ActiveSwitch charge={charge} onSaved={refresh} />)}
            </div>
        </Panel>
    );
}

export default function BillingTab({ tenant }) {
    const id = String(tenant.id);
    const qc = useQueryClient();
    const [cancelNow, setCancelNow] = useState(null); // true | false | null
    const [recording, setRecording] = useState(false);

    const plansQuery = useQuery({ queryKey: ['plans'], queryFn: () => plansAPI.getAll().then(r => r.data || []), staleTime: 5 * 60 * 1000 });
    const subQuery = useQuery({
        queryKey: ['tenant-subscription', id],
        // 404 when no subscription exists yet: that's "none", not an error
        queryFn: () => billingAPI.getSubscription(id).then(r => r.data || null).catch(() => null),
    });
    const summaryQuery = useQuery({ queryKey: ['billing', 'tenant-summary', tenant.id], queryFn: () => fetchTenantSummary(tenant.id), staleTime: 2 * 60 * 1000 });
    const clientId = summaryQuery.data?.client?.id;
    const invoicesQuery = useQuery({ queryKey: ['billing', 'tenant-invoices', tenant.id], queryFn: () => billingAPI.listInvoices({ tenant_id: tenant.id }) });
    const receiptsQuery = useQuery({
        queryKey: ['billing', 'receipts', { client_id: clientId }], enabled: clientId != null,
        queryFn: () => billingAPI.listReceipts({ client_id: clientId }),
    });
    const paymentsQuery = useQuery({ queryKey: ['tenant-payments', id], queryFn: () => billingAPI.getTenantPayments(id).then(r => r.data || []) });

    const sub = subQuery.data;
    const plan = (plansQuery.data || []).find(p => p.id === tenant.plan_id);
    const refreshBilling = () => ['billing', 'invoices', 'invoice'].forEach(k => qc.invalidateQueries({ queryKey: [k] }));
    const refreshSub = () => { qc.invalidateQueries({ queryKey: ['tenant', id] }); qc.invalidateQueries({ queryKey: ['tenant-subscription', id] }); };
    const subAction = useMutation({
        mutationFn: ({ kind, immediate }) => (kind === 'pause' ? billingAPI.pauseSubscription(tenant.id) : kind === 'resume' ? billingAPI.resumeSubscription(tenant.id) : billingAPI.cancelSubscription(tenant.id, { immediate })),
        onSuccess: r => { toast.success(r.message || 'Subscription updated.'); setCancelNow(null); refreshSub(); },
        onError: err => { toast.error(apiError(err, 'Subscription action failed')); setCancelNow(null); },
    });
    const remind = useMutation({
        mutationFn: () => billingAPI.remindClient(clientId),
        onSuccess: r => (r.sent ? toast.success('Reminder sent') : toast.error(r.error || 'No reminder sent: nothing is owed')),
        onError: e => billingError(e, 'Could not send reminder'),
    });
    const busy = subAction.isPending;
    const run = (kind, immediate) => subAction.mutate({ kind, immediate });
    const ended = !sub || ['cancelled', 'expired'].includes(sub.status);
    const trialDays = daysUntil(tenant.trial_ends_at);
    const summary = summaryQuery.data;

    return (
        <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
                <StatCard label="Plan" value={<span className="text-base">{tenant.plan_name || 'Unassigned'}</span>} />
                <StatCard label="Tenant status" value={<span className="text-base capitalize">{tenant.status}</span>} />
                <StatCard
                    label="Trial ends"
                    value={<span className="text-base">{fmtDate(tenant.trial_ends_at) || 'No trial'}</span>}
                    hint={tenant.status === 'trial' && trialDays !== null ? (trialDays >= 0 ? `${trialDays} day(s) left` : 'Trial expired') : undefined}
                />
            </div>

            {plansQuery.isLoading
                ? <Skeleton className="h-40 rounded-md" />
                // remount only when the values the form starts from actually change
                : <BillingForm key={`${tenant.plan_id}|${tenant.status}|${tenant.trial_ends_at}`} tenant={tenant} plans={plansQuery.data || []} />}

            {summaryQuery.isLoading && <Skeleton className="h-24 rounded-md" />}
            {!summaryQuery.isLoading && !summary && <Panel title="Recurring charge"><p className="text-sm text-fg-muted">No billing customer yet</p></Panel>}
            {summary && <ChargePanel summary={summary} tenant={tenant} plan={plan} refresh={() => { qc.invalidateQueries({ queryKey: ['billing'] }); }} />}

            <Panel
                title="Invoices"
                flush
                actions={clientId != null && <Link to={`/billing/invoices/new?client_id=${clientId}`}><Button size="sm" variant="primary">New invoice</Button></Link>}
            >
                <DataTable
                    caption="Invoices"
                    loading={invoicesQuery.isLoading}
                    error={invoicesQuery.error}
                    onRetry={invoicesQuery.refetch}
                    rows={invoicesQuery.data?.data || []}
                    empty={<EmptyState title="No invoices yet" description="Invoices for this tenant appear here." />}
                    columns={[
                        { key: 'number', header: 'Invoice', mono: true, render: i => <Link to={`/billing/invoices/${i.id}`} className="text-accent hover:underline">{i.number || `Draft #${i.id}`}</Link> },
                        { key: 'date', header: 'Date', className: 'whitespace-nowrap text-fg-muted', render: i => fmtDate(i.invoice_date) },
                        { key: 'total', header: 'Total', align: 'right', mono: true, render: i => inr(i.total) },
                        { key: 'balance', header: 'Balance', align: 'right', mono: true, render: i => inr(i.balance) },
                        { key: 'status', header: 'Status', render: i => <Badge tone={statusTone(i.status)} className="capitalize">{String(i.status).replace(/_/g, ' ')}</Badge> },
                    ]}
                />
            </Panel>

            <Panel
                title="Payments"
                flush
                actions={clientId != null && (
                    <>
                        <Button size="sm" onClick={() => remind.mutate()} loading={remind.isPending}>Send reminder</Button>
                        <Button size="sm" variant="primary" onClick={() => setRecording(true)}>Record payment</Button>
                    </>
                )}
            >
                <DataTable
                    caption="Payments"
                    loading={receiptsQuery.isLoading}
                    error={receiptsQuery.error}
                    onRetry={receiptsQuery.refetch}
                    rows={receiptsQuery.data?.data || []}
                    empty={<EmptyState title="No payments yet" description="Recorded payments for this customer appear here." />}
                    columns={[
                        { key: 'date', header: 'Date', className: 'whitespace-nowrap text-fg-muted', render: r => fmtDate(r.received_on) },
                        { key: 'amount', header: 'Amount', align: 'right', mono: true, render: r => inr(r.amount) },
                        { key: 'method', header: 'Method', className: 'capitalize', render: r => String(r.method || '').replace(/_/g, ' ') },
                        { key: 'reference', header: 'Reference', render: r => r.reference || '' },
                        { key: 'status', header: 'Status', render: r => (r.voided_at ? <Badge tone="danger">Voided</Badge> : null) },
                    ]}
                />
            </Panel>
            <RecordPaymentDialog open={recording} clientId={clientId} onClose={() => { setRecording(false); refreshBilling(); qc.invalidateQueries({ queryKey: ['billing'] }); }} />

            {sub && (
                <Panel title="Subscription" description="Razorpay subscription. Pausing or cancelling here does not change tenant status.">
                    <div className="space-y-4">
                        <div className="grid grid-cols-3 gap-3">
                            <StatCard label="Subscription" value={<span className="text-base capitalize">{sub.status}</span>} />
                            <StatCard label="Billing cycle" value={<span className="text-base capitalize">{sub.billing_cycle || 'monthly'}</span>} />
                            <StatCard label="Period ends" value={<span className="text-base">{fmtDate(sub.current_period_end) || 'Not set'}</span>} />
                        </div>
                        <div className="flex flex-wrap gap-2">
                            <Button onClick={() => run('pause')} disabled={sub.status !== 'active' || busy}>Pause subscription</Button>
                            <Button onClick={() => run('resume')} disabled={sub.status !== 'paused' || busy}>Resume subscription</Button>
                            <Button onClick={() => setCancelNow(false)} disabled={ended || busy}>Cancel at period end</Button>
                            <Button variant="danger" onClick={() => setCancelNow(true)} disabled={ended || busy}>Cancel immediately</Button>
                        </div>
                        <DataTable
                            caption="Razorpay payments"
                            loading={paymentsQuery.isLoading}
                            error={paymentsQuery.error}
                            onRetry={paymentsQuery.refetch}
                            rows={paymentsQuery.data || []}
                            empty={<EmptyState title="No Razorpay payments" description="Subscription payments appear here." />}
                            columns={[
                                { key: 'date', header: 'Date', className: 'whitespace-nowrap text-fg-muted', render: p => fmtDate(p.created_at) },
                                { key: 'invoice', header: 'Invoice', mono: true, className: 'text-fg-muted', render: p => p.invoice_number || '—' },
                                { key: 'amount', header: 'Amount', align: 'right', mono: true, render: p => inr(parseFloat(p.amount)) },
                                { key: 'status', header: 'Status', render: p => <Badge tone={PAYMENT_TONE[String(p.status).toLowerCase()] || 'warning'} className="capitalize">{p.status}</Badge> },
                            ]}
                        />
                    </div>
                </Panel>
            )}

            <ConfirmDialog
                open={cancelNow !== null}
                onClose={() => setCancelNow(null)}
                onConfirm={() => run('cancel', cancelNow)}
                loading={busy}
                title={cancelNow ? 'Cancel subscription now?' : 'Cancel at period end?'}
                message={cancelNow ? 'The Razorpay subscription is cancelled immediately.' : 'Razorpay is asked to cancel when the current billing period ends.'}
                confirmText={cancelNow ? 'Cancel now' : 'Schedule cancel'}
            />
        </div>
    );
}
