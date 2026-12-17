import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { FiPlus } from '../../components/icons/FeatherIcons';
import { billingAPI } from '../../api';
import CustomerSelect from '../../components/billing/CustomerSelect';
import { Badge, Button, ConfirmDialog, DataTable, EmptyState, Field, Input, PageHeader, Panel } from '../../components/ui';
import { fmtDate } from '../tenants/detail/helpers';
import { inr } from './format';
import { billingError } from './billingToast';
import RecordPaymentDialog from './RecordPaymentDialog';

const PAGE_SIZE = 50;
const humanize = s => s.replace(/_/g, ' ').replace(/^\w/, c => c.toUpperCase());

export default function Payments() {
    const qc = useQueryClient();
    const [filters, setFilters] = useState({ client_id: null, from: '', to: '' });
    const [page, setPage] = useState(1);
    const [recording, setRecording] = useState(false);
    const [voiding, setVoiding] = useState(null);
    const setFilter = (k, v) => { setFilters(f => ({ ...f, [k]: v })); setPage(1); };

    const params = { page };
    if (filters.client_id != null) params.client_id = filters.client_id;
    if (filters.from) params.from = filters.from;
    if (filters.to) params.to = filters.to;
    const query = useQuery({ queryKey: ['billing', 'receipts', params], queryFn: () => billingAPI.listReceipts(params), staleTime: 2 * 60 * 1000 });
    const rows = query.data?.data || [];
    const pages = Math.max(Math.ceil((query.data?.total || 0) / PAGE_SIZE), 1);

    const voidReceipt = useMutation({
        mutationFn: id => billingAPI.voidReceipt(id),
        onSuccess: () => { ['billing', 'invoice', 'invoices', 'expenses'].forEach(k => qc.invalidateQueries({ queryKey: [k] })); toast.success('Payment voided'); setVoiding(null); },
        onError: e => { billingError(e, 'Could not void payment'); setVoiding(null); },
    });

    const columns = [
        { key: 'received_on', header: 'Date', render: r => fmtDate(r.received_on) },
        { key: 'customer', header: 'Customer' },
        { key: 'amount', header: 'Amount', align: 'right', mono: true, render: r => inr(r.amount) },
        { key: 'method', header: 'Method', render: r => humanize(r.method || '') },
        { key: 'reference', header: 'Reference', render: r => r.reference || '' },
        // the list endpoint returns the allocated total, not invoice numbers
        { key: 'allocated', header: 'Applied to invoices', align: 'right', mono: true, render: r => (r.voided_at ? '' : `${inr(r.allocated)}${r.amount - r.allocated > 0 ? ` (credit ${inr(r.amount - r.allocated)})` : ''}`) },
        {
            key: 'state', header: 'Status',
            render: r => (
                <span className="inline-flex gap-1">
                    {r.voided_at ? <Badge tone="danger">Voided</Badge> : null}
                    {r.is_legacy ? <Badge tone="neutral">Legacy</Badge> : null}
                </span>
            ),
        },
        { key: 'actions', header: <span className="sr-only">Actions</span>, render: r => !r.voided_at && <Button size="sm" variant="danger" onClick={() => setVoiding(r)}>Void</Button> },
    ];

    return (
        <>
            <PageHeader
                title="Payments"
                description="Money received from customers, and the invoices it was applied to."
                actions={<Button variant="primary" onClick={() => setRecording(true)}><FiPlus aria-hidden="true" className="size-4" />Record payment</Button>}
            />
            <div className="mb-4 grid gap-3 sm:grid-cols-3">
                <Field label="Customer"><CustomerSelect value={filters.client_id} onChange={id => setFilter('client_id', id)} /></Field>
                <Field label="From"><Input type="date" value={filters.from} onChange={e => setFilter('from', e.target.value)} /></Field>
                <Field label="To"><Input type="date" value={filters.to} onChange={e => setFilter('to', e.target.value)} /></Field>
            </div>
            {filters.client_id != null && <Button size="sm" className="mb-3" onClick={() => setFilter('client_id', null)}>Clear customer</Button>}
            <Panel flush>
                <DataTable
                    caption="Payments"
                    columns={columns}
                    rows={rows}
                    loading={query.isLoading}
                    error={query.error}
                    onRetry={query.refetch}
                    empty={<EmptyState title="No payments here" description="Record a payment, or change the filters." />}
                />
                {rows.length > 0 && (
                    <div className="flex items-center justify-end gap-2 border-t border-border px-4 py-2 text-sm">
                        <Button size="sm" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>Previous</Button>
                        <span className="text-fg-muted">Page {page} of {pages}</span>
                        <Button size="sm" disabled={page >= pages} onClick={() => setPage(p => p + 1)}>Next</Button>
                    </div>
                )}
            </Panel>
            <RecordPaymentDialog open={recording} onClose={() => setRecording(false)} />
            <ConfirmDialog
                open={!!voiding}
                onClose={() => setVoiding(null)}
                onConfirm={() => voidReceipt.mutate(voiding.id)}
                loading={voidReceipt.isPending}
                title="Void this payment?"
                message={voiding && `${inr(voiding.amount)} from ${voiding.customer}. Invoices it paid go back to open and the linked finance entries are removed.`}
                confirmText="Void payment"
            />
        </>
    );
}
