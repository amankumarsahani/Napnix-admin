import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { billingAPI } from '../../api';
import CustomerSelect from '../../components/billing/CustomerSelect';
import { Button, EmptyState, ErrorState, PageHeader, Panel, Select, Skeleton } from '../../components/ui';
import { apiError, fmtDate } from '../tenants/detail/helpers';
import { inr } from './format';

const LINES = [['crm_subscription', 'CRM subscription'], ['ads_management', 'Ads management'], ['web_services', 'Web services'], ['other', 'Other']];

/** Old deposits that were typed in before billing existed: attach each one to a customer so it becomes a payment. */
export default function LinkDeposits() {
    const query = useQuery({ queryKey: ['billing', 'legacy-deposits'], queryFn: () => billingAPI.legacyDeposits(), staleTime: 2 * 60 * 1000 });
    const rows = query.data || [];
    return (
        <div className="max-w-5xl mx-auto">
            <PageHeader back={{ to: '/expenses', label: 'Finance Tracker' }} title="Link old deposits" description="Match each customer deposit to its customer. It then counts as a payment." />
            {query.isLoading ? <Skeleton className="h-40 rounded-md" />
                : query.isError ? <ErrorState error={query.error} onRetry={query.refetch} />
                : rows.length === 0 ? <EmptyState title="Nothing to link" description="Every earlier deposit is already linked to a customer." />
                : <Panel flush><ul className="divide-y divide-border">{rows.map(r => <DepositRow key={r.id} row={r} />)}</ul></Panel>}
        </div>
    );
}

function DepositRow({ row }) {
    const qc = useQueryClient();
    // the customer picked in the Finance Tracker wins over a name match
    const [clientId, setClientId] = useState(row.client_id ?? row.suggestions?.[0]?.client_id ?? null);
    const [line, setLine] = useState(row.category === 'Subscription Revenue' ? 'crm_subscription' : 'other');
    const [error, setError] = useState(null);
    const link = useMutation({
        mutationFn: () => billingAPI.linkDeposit(row.id, { client_id: clientId, revenue_line: line }),
        onSuccess: () => {
            toast.success('Deposit linked');
            qc.invalidateQueries({ queryKey: ['billing'] });
            qc.invalidateQueries({ queryKey: ['expenses'] });
            qc.invalidateQueries({ queryKey: ['expenses-stats'] });
        },
        onError: e => setError(apiError(e, 'Could not link this deposit')),
    });
    return (
        <li className="p-4 grid gap-3 md:grid-cols-[1fr_16rem_11rem_auto] items-start">
            <div className="text-sm min-w-0">
                <p className="font-medium text-fg">{row.vendor || 'No source'} <span className="font-mono tabular-nums">{inr(row.amount)}</span></p>
                <p className="text-fg-muted">{fmtDate(row.date)}{row.description ? ` · ${row.description}` : ''}</p>
                {error && <p role="alert" className="text-danger mt-1">{error}</p>}
            </div>
            <CustomerSelect value={clientId} onChange={id => { setClientId(id); setError(null); }} aria-label="Customer" />
            <Select value={line} onChange={e => setLine(e.target.value)} aria-label="Revenue line">
                {LINES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </Select>
            <Button variant="primary" disabled={clientId == null} loading={link.isPending} onClick={() => { setError(null); link.mutate(); }}>Confirm</Button>
        </li>
    );
}
