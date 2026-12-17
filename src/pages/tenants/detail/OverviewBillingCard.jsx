import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Badge, Panel, Skeleton } from '../../../components/ui';
import { cx } from '../../../components/ui/cx';
import { fmtDate, inr } from './helpers';
import { fetchTenantSummary } from './tenantSummary';

const Row = ({ label, children }) => (
    <div>
        <p className="text-xs text-fg-muted">{label}</p>
        <p className="text-sm font-medium text-fg">{children}</p>
    </div>
);

export default function OverviewBillingCard({ tenantId }) {
    const { data, isLoading, error } = useQuery({
        queryKey: ['billing', 'tenant-summary', tenantId],
        queryFn: () => fetchTenantSummary(tenantId),
        staleTime: 2 * 60 * 1000,
    });

    let body;
    if (isLoading) body = <Skeleton className="h-16 rounded-md" />;
    else if (error) body = <p role="alert" className="text-sm text-danger">Could not load billing.</p>;
    else if (!data) body = <p className="text-sm text-fg-muted">No billing customer yet</p>;
    else {
        const { client, charge, balance, overdue, last_receipt: last } = data;
        body = (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
                <Row label="Customer"><Link to={`/clients/${client.id}`} className="text-accent hover:underline">{client.name || client.company}</Link></Row>
                <Row label="Recurring">
                    {charge ? <>{`${inr(charge.amount)} / ${charge.cycle}`}{!charge.active && <Badge tone="warning" className="ml-2">Paused</Badge>}</> : (
                        <span className="font-normal text-fg-muted"><span>No recurring charge</span> · <Link to="?tab=billing" className="text-accent hover:underline">Set up billing</Link></span>
                    )}
                </Row>
                <Row label="Next invoice">{(charge?.active && fmtDate(data.next_invoice_date)) || '—'}</Row>
                <Row label="Owed"><span className={cx(overdue && 'text-danger')}>{inr(balance)}</span></Row>
                <Row label="Last payment">{last ? `${inr(last.amount)} · ${fmtDate(last.received_on)}` : '—'}</Row>
            </div>
        );
    }
    return <Panel title="Billing">{body}</Panel>;
}
