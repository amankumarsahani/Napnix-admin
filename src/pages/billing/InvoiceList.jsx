import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { FiPlus } from '../../components/icons/FeatherIcons';
import { billingAPI } from '../../api';
import { Badge, Button, Checkbox, DataTable, EmptyState, PageHeader, Panel, Tabs } from '../../components/ui';
import { fmtDate } from '../tenants/detail/helpers';
import { inr, statusTone } from './format';
import { billingError } from './billingToast';

const PAGE_SIZE = 50;
const TABS = [
    { id: 'all', label: 'All' }, { id: 'draft', label: 'Drafts' }, { id: 'open', label: 'Open' },
    { id: 'overdue', label: 'Overdue' }, { id: 'paid', label: 'Paid' }, { id: 'void', label: 'Void' },
];
const humanize = s => s.replace(/_/g, ' ').replace(/^\w/, c => c.toUpperCase());
const newestFirst = (a, b) => (b.invoice_date || '').localeCompare(a.invoice_date || '') || b.id - a.id;

// The backend filters on one status at a time, so Open (issued + partially paid) is two calls merged.
async function fetchInvoices(tab, page) {
    if (tab === 'open') {
        const [a, b] = await Promise.all(['issued', 'partially_paid'].map(status => billingAPI.listInvoices({ status, page })));
        return { data: [...a.data, ...b.data].sort(newestFirst), total: a.total + b.total, pages: Math.max(Math.ceil(a.total / PAGE_SIZE), Math.ceil(b.total / PAGE_SIZE)) };
    }
    const params = { page };
    if (tab === 'overdue') params.overdue = 1;
    else if (tab !== 'all') params.status = tab;
    const r = await billingAPI.listInvoices(params);
    return { ...r, pages: Math.ceil(r.total / PAGE_SIZE) };
}

export default function InvoiceList() {
    const navigate = useNavigate();
    const qc = useQueryClient();
    const [tab, setTab] = useState('all');
    const [page, setPage] = useState(1);
    const [picked, setPicked] = useState([]);

    const query = useQuery({ queryKey: ['invoices', tab, page], queryFn: () => fetchInvoices(tab, page), staleTime: 2 * 60 * 1000 });
    const rows = query.data?.data || [];

    const changeTab = id => { setTab(id); setPage(1); setPicked([]); };
    const toggle = id => setPicked(p => (p.includes(id) ? p.filter(x => x !== id) : [...p, id]));

    const bulk = useMutation({
        mutationFn: () => billingAPI.issueInvoices({ ids: picked }),
        onSuccess: ({ results }) => {
            const failed = results.filter(r => !r.ok);
            if (results.length > failed.length) toast.success(`Issued ${results.length - failed.length} invoice(s)`);
            // one settings problem blocks every draft, so show it once with its link
            const blocked = failed.find(r => r.settings_url);
            if (blocked) billingError({ response: { status: 409, data: blocked } });
            failed.filter(r => !r.settings_url).forEach(r => toast.error(`Draft #${r.id}: ${r.error}`));
            setPicked(failed.map(r => r.id));
            qc.invalidateQueries({ queryKey: ['invoices'] });
        },
        onError: err => billingError(err, 'Could not issue invoices'),
    });

    const columns = [
        {
            key: 'pick', header: <span className="sr-only">Select</span>, className: 'w-10',
            render: r => r.status === 'draft' && (
                <span onClick={e => e.stopPropagation()}><Checkbox aria-label={`Select draft #${r.id}`} label="" checked={picked.includes(r.id)} onChange={() => toggle(r.id)} /></span>
            ),
        },
        { key: 'number', header: 'Number', mono: true, render: r => r.number || `Draft #${r.id}` },
        { key: 'customer', header: 'Customer' },
        { key: 'invoice_date', header: 'Date', render: r => fmtDate(r.invoice_date) },
        { key: 'due_date', header: 'Due', render: r => fmtDate(r.due_date) },
        { key: 'total', header: 'Total', align: 'right', mono: true, render: r => inr(r.total) },
        { key: 'balance', header: 'Balance', align: 'right', mono: true, render: r => (r.status === 'draft' ? '' : inr(r.balance)) },
        {
            key: 'status', header: 'Status',
            render: r => (
                <span className="inline-flex gap-1">
                    <Badge tone={statusTone(r.status)}>{humanize(r.status)}</Badge>
                    {r.overdue && <Badge tone="danger">Overdue</Badge>}
                </span>
            ),
        },
    ];
    const sum = k => rows.reduce((s, r) => s + r[k], 0);

    return (
        <>
            <PageHeader
                title="Invoices"
                description="Drafts stay drafts until you issue them. Nothing is sent automatically."
                actions={
                    <>
                        {picked.length > 0 && <Button loading={bulk.isPending} onClick={() => bulk.mutate()}>Issue selected ({picked.length})</Button>}
                        <Button variant="primary" onClick={() => navigate('/billing/invoices/new')}><FiPlus aria-hidden="true" className="size-4" />New invoice</Button>
                    </>
                }
            />
            <Tabs tabs={TABS} value={tab} onChange={changeTab} label="Invoice status" className="mb-4" />
            <Panel flush>
                <DataTable
                    caption="Invoices"
                    columns={columns}
                    rows={rows}
                    loading={query.isLoading}
                    error={query.error}
                    onRetry={query.refetch}
                    onRowClick={r => navigate(`/billing/invoices/${r.id}`)}
                    empty={<EmptyState title="No invoices here" description="Create an invoice, or change the tab." />}
                />
                {rows.length > 0 && (
                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-2 text-sm">
                        <span className="text-fg-muted">
                            Shown: <span className="font-mono tabular-nums text-fg">{inr(sum('total'))}</span> total,{' '}
                            <span className="font-mono tabular-nums text-fg">{inr(sum('balance'))}</span> balance
                        </span>
                        <span className="flex items-center gap-2">
                            <Button size="sm" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>Previous</Button>
                            <span className="text-fg-muted">Page {page} of {Math.max(query.data.pages, 1)}</span>
                            <Button size="sm" disabled={page >= query.data.pages} onClick={() => setPage(p => p + 1)}>Next</Button>
                        </span>
                    </div>
                )}
            </Panel>
        </>
    );
}
