import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import InvoiceDetail from '../InvoiceDetail';
import { billingAPI, clientsAPI } from '../../../api';

vi.mock('../../../api', () => ({
    billingAPI: { getInvoice: vi.fn(), listReceipts: vi.fn(), allocateCredit: vi.fn() },
    clientsAPI: { getStatement: vi.fn() },
}));
vi.mock('../RecordPaymentDialog', () => ({ default: () => null }));
vi.mock('../InvoiceEditor', () => ({ default: () => null }));

const inv = {
    id: 10, number: 'NPX/26-27/0001', status: 'issued', client_id: 3, bill_to: { name: 'Asha' }, lines: [],
    allocations: [], credit_notes: [], subtotal: 1000, cgst: 0, sgst: 0, igst: 0, total: 1000, amount_paid: 0, amount_credited: 0, balance: 1000,
};
const setup = () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
        <QueryClientProvider client={qc}>
            <MemoryRouter initialEntries={['/billing/invoices/10']}>
                <Routes><Route path="/billing/invoices/:id" element={<InvoiceDetail />} /></Routes>
            </MemoryRouter>
        </QueryClientProvider>
    );
};

describe('Apply credit on an invoice', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        billingAPI.getInvoice.mockResolvedValue(inv);
        billingAPI.listReceipts.mockResolvedValue({ data: [
            { id: 4, received_on: '2026-12-01', amount: 900, unallocated: 600, method: 'upi', reference: 'UTR4', is_legacy: 0, voided_at: null },
            { id: 5, received_on: '2026-11-01', amount: 300, unallocated: 0, method: 'cash', reference: null, is_legacy: 0, voided_at: null },
        ], total: 2 });
        billingAPI.allocateCredit.mockResolvedValue({ id: 4 });
    });

    it('lists receipts with credit left, caps the amount at the credit, and allocates', async () => {
        clientsAPI.getStatement.mockResolvedValue({ credit: 500 });
        setup();
        await userEvent.click(await screen.findByRole('button', { name: 'Apply credit' }));
        const receipt = await screen.findByLabelText('Receipt');
        expect(receipt.querySelectorAll('option')).toHaveLength(1);
        const amount = screen.getByLabelText(/^Amount/);
        expect(amount).toHaveValue('500');
        await userEvent.clear(amount);
        await userEvent.type(amount, '501');
        expect(screen.getByRole('button', { name: 'Apply' })).toBeDisabled();
        await userEvent.clear(amount);
        await userEvent.type(amount, '400');
        await userEvent.click(screen.getByRole('button', { name: 'Apply' }));
        await waitFor(() => expect(billingAPI.allocateCredit).toHaveBeenCalledWith(4, { invoice_id: 10, amount: '400' }));
    });

    it('no credit, no button', async () => {
        clientsAPI.getStatement.mockResolvedValue({ credit: 0 });
        setup();
        await screen.findByRole('button', { name: 'Record payment' });
        await waitFor(() => expect(clientsAPI.getStatement).toHaveBeenCalled());
        expect(screen.queryByRole('button', { name: 'Apply credit' })).not.toBeInTheDocument();
    });
});
