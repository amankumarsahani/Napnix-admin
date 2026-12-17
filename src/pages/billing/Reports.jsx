import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { billingAPI } from '../../api';
import CustomerSelect from '../../components/billing/CustomerSelect';
import { useChartTheme } from '../../components/charts/useChartTheme';
import { Button, DataTable, EmptyState, Field, Input, PageHeader, Panel, QueryState, Select } from '../../components/ui';
import { billingError } from './billingToast';
import { fyList, inr, istToday, monthRange } from './format';

const STALE = 2 * 60 * 1000;
const LINES = { crm_subscription: 'CRM subscription', ads_management: 'Ads management', web_services: 'Web services', other: 'Other', unassigned: 'Unassigned' };
const lineName = l => LINES[l] || l;
const lakh = v => (Math.abs(v) >= 100000 ? `${(v / 100000).toFixed(1)}L` : v);

const ChartTooltip = ({ active, payload, label }) => {
    if (!active || !payload?.length) return null;
    return (
        <div className="rounded-sm border border-border bg-surface px-3 py-2 text-xs text-fg shadow-pop">
            <p className="font-semibold mb-1">{label}</p>
            {payload.map((e, i) => (
                <p key={i} className="flex items-center gap-1.5">
                    <span aria-hidden="true" className="size-2 rounded-full inline-block" style={{ background: e.color }} />
                    {e.name}: <span className="font-mono tabular-nums font-semibold ml-1">{inr(e.value)}</span>
                </p>
            ))}
        </div>
    );
};

function MonthChart({ data, bars }) {
    const t = useChartTheme();
    return (
        <div className="h-64 p-4" role="img" aria-label="Monthly bar chart">
            <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data}>
                    <CartesianGrid stroke={t.grid} vertical={false} />
                    <XAxis dataKey="month" tick={{ fill: t.muted, fontSize: 12 }} />
                    <YAxis tick={{ fill: t.muted, fontSize: 12 }} tickFormatter={lakh} width={48} />
                    <Tooltip content={<ChartTooltip />} />
                    {bars.length > 1 && <Legend />}
                    {bars.map(([key, name], i) => <Bar key={key} dataKey={key} name={name} fill={t.series[i]} radius={[2, 2, 0, 0]} />)}
                </BarChart>
            </ResponsiveContainer>
        </div>
    );
}

export default function Reports() {
    const fys = useMemo(() => fyList(), []);
    const thisMonth = istToday().slice(0, 7);
    const [mode, setMode] = useState('fy');
    const [fy, setFy] = useState(fys[0]);
    const [months, setMonths] = useState({ from: thisMonth, to: thisMonth });
    const [clientId, setClientId] = useState(null);
    const [line, setLine] = useState('');
    const [basis, setBasis] = useState('invoiced');

    const rangeParams = mode === 'fy' ? { fy } : monthRange(months.from, months.to);
    const badRange = mode === 'range' && (!months.from || !months.to || months.to < months.from);
    const filtered = { ...rangeParams, ...(clientId != null && { client_id: clientId }), ...(line && { revenue_line: line }) };
    const q = (key, fn, params) => ({ queryKey: ['billing', 'reports', key, params], queryFn: () => fn(params), staleTime: STALE, enabled: !badRange });

    const dues = useQuery({ ...q('dues', billingAPI.reports.dues, clientId != null ? { client_id: clientId } : {}), enabled: true });
    const collections = useQuery(q('collections', billingAPI.reports.collections, filtered));
    const profit = useQuery(q('profit', billingAPI.reports.profit, { ...rangeParams, basis }));
    const gst = useQuery({ queryKey: ['billing', 'reports', 'gst'], queryFn: () => billingAPI.reports.gstThreshold(), staleTime: STALE });
    const legacy = useQuery({ queryKey: ['billing', 'legacy-deposits'], queryFn: () => billingAPI.legacyDeposits(), staleTime: STALE });
    const unlinked = legacy.data?.length || 0;

    const [exporting, setExporting] = useState('');
    const exportCsv = async kind => {
        setExporting(kind);
        try { await billingAPI.downloadExport(kind, rangeParams); } catch (e) { billingError(e, 'Could not export'); } finally { setExporting(''); }
    };

    const duesCols = [
        { key: 'name', header: 'Customer' },
        ...[['current', 'Not due'], ['b0_30', '0-30 days'], ['b31_60', '31-60'], ['b61_90', '61-90'], ['b90', '90+'], ['total', 'Total']]
            .map(([key, header]) => ({ key, header, align: 'right', mono: true, render: r => inr(r[key]) })),
    ];

    return (
        <>
            <PageHeader
                title="Reports"
                description="Dues, collections, profit and GST turnover."
                actions={['sales', 'receipts', 'expenses'].map(k => (
                    <Button key={k} size="sm" disabled={badRange} loading={exporting === k} onClick={() => exportCsv(k)}>Export {k} CSV</Button>
                ))}
            />
            {unlinked > 0 && (
                <p role="status" className="mb-4 rounded-sm border border-border bg-surface-2 px-3 py-2 text-sm text-fg">
                    {unlinked} unlinked deposit{unlinked === 1 ? '' : 's'} are missing from these numbers.{' '}
                    <Link to="/billing/link-deposits" className="underline font-medium">Link deposits</Link>
                </p>
            )}
            <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <Field label="Period">
                    <Select value={mode === 'fy' ? fy : 'range'} onChange={e => { if (e.target.value === 'range') setMode('range'); else { setMode('fy'); setFy(e.target.value); } }}>
                        {fys.map(f => <option key={f} value={f}>FY {f}</option>)}
                        <option value="range">Custom months</option>
                    </Select>
                </Field>
                {mode === 'range' && (
                    <>
                        <Field label="From month"><Input type="month" value={months.from} onChange={e => setMonths(m => ({ ...m, from: e.target.value }))} /></Field>
                        <Field label="To month" error={badRange && months.from && months.to ? 'To is before from' : undefined}><Input type="month" value={months.to} onChange={e => setMonths(m => ({ ...m, to: e.target.value }))} /></Field>
                    </>
                )}
                <Field label="Customer"><CustomerSelect value={clientId} onChange={setClientId} /></Field>
                <Field label="Revenue line">
                    <Select value={line} onChange={e => setLine(e.target.value)}>
                        <option value="">All lines</option>
                        {Object.entries(LINES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </Select>
                </Field>
                <Field label="Profit basis">
                    <Select value={basis} onChange={e => setBasis(e.target.value)}>
                        <option value="invoiced">Invoiced</option>
                        <option value="received">Received</option>
                    </Select>
                </Field>
            </div>

            <div className="space-y-4">
                <Panel title="GST registration threshold" description={gst.data ? `FY ${gst.data.fy}` : undefined}>
                    <QueryState query={gst} isEmpty={() => false}>
                        {g => {
                            const pct = Math.min((g.turnover / g.limit) * 100, 100);
                            return (
                                <div>
                                    <p className="text-sm text-fg">{inr(g.turnover)} of {inr(g.limit)}{g.warn && <span className="ml-2 font-medium text-warning">Warning: nearing the limit (from {inr(g.warnAt)}).</span>}</p>
                                    <div className="mt-2 h-2 rounded-full bg-surface-3" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)} aria-label="GST turnover">
                                        <div className={`h-2 rounded-full ${g.warn ? 'bg-warning' : 'bg-accent'}`} style={{ width: `${pct}%` }} />
                                    </div>
                                </div>
                            );
                        }}
                    </QueryState>
                </Panel>

                <Panel title="Dues" description="Open invoice balances by age." flush>
                    <DataTable caption="Dues" columns={duesCols} rows={dues.data || []} rowKey={r => r.client_id} loading={dues.isLoading} error={dues.error} onRetry={dues.refetch}
                        empty={<EmptyState title="No dues" description="Nothing is owed right now." />} />
                </Panel>

                <Panel title="Collections" description="Money received per month." flush>
                    <QueryState query={collections} select={d => d.byMonth} empty={<EmptyState title="No collections" description="No payments in this period." />}>
                        {() => (
                            <>
                                <MonthChart data={collections.data.byMonth} bars={[['amount', 'Received']]} />
                                <DataTable caption="Collections by line" columns={[{ key: 'line', header: 'Revenue line', render: r => lineName(r.line) }, { key: 'amount', header: 'Received', align: 'right', mono: true, render: r => inr(r.amount) }]} rows={collections.data.byLine} rowKey={r => r.line} />
                            </>
                        )}
                    </QueryState>
                </Panel>

                <Panel title="Profit" description={`Income ${basis === 'invoiced' ? 'invoiced' : 'received'} (before GST) less approved expenses.`} flush>
                    <QueryState query={profit} select={d => d.byMonth} empty={<EmptyState title="No activity" description="No income or expenses in this period." />}>
                        {() => (
                            <>
                                <MonthChart data={profit.data.byMonth} bars={[['income', 'Income'], ['expense', 'Expense'], ['profit', 'Profit']]} />
                                <p className="px-4 pb-3 text-xs text-fg-muted">Capital in {inr(profit.data.capital.in)}, capital out {inr(profit.data.capital.out)} (not counted in profit).</p>
                            </>
                        )}
                    </QueryState>
                </Panel>
            </div>
        </>
    );
}
