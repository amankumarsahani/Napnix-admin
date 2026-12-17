const r2 = x => Math.round(x * 100) / 100;

/** Spread `amount` over open invoices, oldest invoice_date first. credit = what no invoice took. */
export function fillAllocations(openInvoices, amount) {
    let left = r2(Number(amount) > 0 ? Number(amount) : 0);
    const allocations = [];
    const oldestFirst = [...openInvoices].sort((a, b) => (a.invoice_date || '').localeCompare(b.invoice_date || '') || a.id - b.id);
    for (const inv of oldestFirst) {
        if (left <= 0) break;
        const take = r2(Math.min(left, inv.balance));
        if (take <= 0) continue;
        allocations.push({ invoiceId: inv.id, amount: take });
        left = r2(left - take);
    }
    return { allocations, credit: left };
}

/** Client-side guard (the backend still validates): message when rows break the rules, else null. */
export function overAllocation(rows, amount, openInvoices) {
    const total = r2(rows.reduce((s, r) => s + (Number(r.amount) || 0), 0));
    if (total > r2(Number(amount) || 0)) return 'Allocated total exceeds the payment amount';
    for (const r of rows) {
        const inv = openInvoices.find(i => i.id === r.invoiceId);
        if (inv && r2(Number(r.amount) || 0) > inv.balance) return `Allocation for ${inv.number || `#${inv.id}`} is above its balance`;
    }
    return null;
}
