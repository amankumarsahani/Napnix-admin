import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { billingAPI, clientsAPI } from '../../api';
import { Badge, Button, DataTable, Panel } from '../../components/ui';
import { fmtDate } from '../tenants/detail/helpers';
import { inr, statusTone } from '../billing/format';
import { billingError } from '../billing/billingToast';
import RecordPaymentDialog from '../billing/RecordPaymentDialog';

const humanize = s => String(s).replace(/_/g, ' ').replace(/^\w/, c => c.toUpperCase());

/** Billing statement of one client: invoices, payments, credit. */
export default function ClientStatement({ clientId }) {
    const qc = useQueryClient();
    const [recording, setRecording] = useState(false);
    const query = useQuery({
        queryKey: ['billing', 'statement', clientId],
        queryFn: () => clientsAPI.getStatement(clientId),
        staleTime: 2 * 60 * 1000,
    });
    const remind = useMutation({
        mutationFn: () => billingAPI.remindClient(clientId),
        onSuccess: r => (r.sent
            ? toast.success(`Reminder sent for ${r.invoices} invoice${r.invoices === 1 ? '' : 's'}`)
            : toast.error(r.error || 'Nothing to remind: no overdue invoices')),
        onError: e => billingError(e, 'Could not send the reminder'),
    });
    const d = query.data;
    const receipts = (d?.receipts || []).filter(r => !r.voided_at);

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm text-fg-muted">Unused credit: <span className="font-mono tabular-nums font-semibold text-fg">{inr(d?.credit)}</span></p>
                <div className="flex gap-2">
                    <Button onClick={() => remind.mutate()} loading={remind.isPending}>Send reminder</Button>
                    <Button variant="primary" onClick={() => setRecording(true)}>Record payment</Button>
                </div>
            </div>
            <Panel title="Invoices" flush>
                <DataTable
                    caption="Client invoices"
                    loading={query.isLoading}
                    error={query.error}
                    onRetry={query.refetch}
                    rows={d?.invoices || []}
                    columns={[
                        { key: 'number', header: 'Number', render: r => <Link to={`/billing/invoices/${r.id}`} className="text-accent hover:underline">{r.number}</Link> },
                        { key: 'date', header: 'Date', render: r => fmtDate(r.invoice_date) || '—' },
                        { key: 'total', header: 'Total', align: 'right', mono: true, render: r => inr(r.total) },
                        { key: 'balance', header: 'Balance', align: 'right', mono: true, render: r => inr(r.balance) },
                        { key: 'status', header: 'Status', render: r => <Badge tone={statusTone(r.status)}>{humanize(r.status)}</Badge> },
                    ]}
                />
            </Panel>
            <Panel title="Payments" flush>
                <DataTable
                    caption="Client payments"
                    loading={query.isLoading}
                    rows={receipts}
                    columns={[
                        { key: 'date', header: 'Received', render: r => fmtDate(r.received_on) || '—' },
                        { key: 'amount', header: 'Amount', align: 'right', mono: true, render: r => inr(r.amount) },
                        { key: 'method', header: 'Method', render: r => humanize(r.method) },
                        { key: 'ref', header: 'Reference', render: r => r.reference || '—' },
                    ]}
                />
            </Panel>
            <RecordPaymentDialog open={recording} clientId={Number(clientId)} onClose={() => { setRecording(false); qc.invalidateQueries({ queryKey: ['billing'] }); }} />
        </div>
    );
}
