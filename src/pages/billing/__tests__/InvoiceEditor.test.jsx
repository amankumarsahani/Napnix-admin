import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import InvoiceEditor from '../InvoiceEditor';
import { billingAPI } from '../../../api';

vi.mock('../../../api', () => ({
    billingAPI: { getSettings: vi.fn(), getInvoice: vi.fn(), createInvoice: vi.fn(), updateInvoice: vi.fn() },
}));
vi.mock('../../../components/billing/CustomerSelect', () => ({
    default: ({ value, onChange }) => (
        <button type="button" onClick={() => onChange(7, { id: 7, name: 'Acme' })}>{value ? 'Customer: Acme' : 'Pick customer'}</button>
    ),
}));

const setup = () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
        <QueryClientProvider client={qc}>
            <MemoryRouter initialEntries={['/billing/invoices/new']}>
                <Routes>
                    <Route path="/billing/invoices/new" element={<InvoiceEditor />} />
                    <Route path="/billing/invoices/:id" element={<p>detail page</p>} />
                </Routes>
            </MemoryRouter>
        </QueryClientProvider>
    );
};

const fillLine = async (n, qty, rate) => {
    const q = screen.getByLabelText(`Line ${n} quantity`), r = screen.getByLabelText(`Line ${n} rate`);
    await userEvent.clear(q); await userEvent.type(q, String(qty));
    await userEvent.clear(r); await userEvent.type(r, String(rate));
};

describe('InvoiceEditor', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        billingAPI.getSettings.mockResolvedValue({ gstin: '', default_due_days: 7 });
    });

    it('shows the live total for two lines', async () => {
        setup();
        await userEvent.click(await screen.findByRole('button', { name: /add line/i }));
        await fillLine(1, 1, 1000);
        await fillLine(2, 2, 250);
        expect(screen.getByTestId('invoice-total')).toHaveTextContent('₹1,500.00');
    });

    it('disables Save until a customer is chosen', async () => {
        setup();
        const save = await screen.findByRole('button', { name: /save draft/i });
        expect(save).toBeDisabled();
        await userEvent.click(screen.getByRole('button', { name: 'Pick customer' }));
        expect(save).toBeEnabled();
    });

    it('labels the total "before tax" only when a GSTIN is saved', async () => {
        billingAPI.getSettings.mockResolvedValue({ gstin: '27ABCDE1234F1Z5', default_due_days: 7 });
        setup();
        expect(await screen.findByText('Total (before tax)')).toBeInTheDocument();
    });
});
