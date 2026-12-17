import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import OverviewBillingCard from '../OverviewBillingCard';
import { billingAPI } from '../../../../api';

vi.mock('../../../../api', () => ({ billingAPI: { tenantSummary: vi.fn() } }));

const setup = () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
        <QueryClientProvider client={qc}>
            <MemoryRouter><OverviewBillingCard tenantId={5} /></MemoryRouter>
        </QueryClientProvider>
    );
};
const client = { id: 9, name: 'Acme' };

describe('OverviewBillingCard', () => {
    it('shows amount owed in danger style when overdue, and the last payment', async () => {
        billingAPI.tenantSummary.mockResolvedValue({
            client, charge: { amount: 1000, cycle: 'monthly', active: true }, next_invoice_date: '2026-12-20',
            balance: 2000, overdue: true, last_receipt: { amount: 1000, received_on: '2026-12-17' },
        });
        setup();
        const owed = await screen.findByText('₹2,000.00');
        expect(owed.className).toMatch(/text-danger/);
        expect(screen.getByText(/17 Dec 2026/)).toBeInTheDocument();
        expect(screen.getByText('₹1,000.00 / monthly')).toBeInTheDocument();
        expect(screen.getByRole('link', { name: 'Acme' })).toHaveAttribute('href', '/clients/9');
    });

    it('a paused charge shows Paused and no next invoice date', async () => {
        billingAPI.tenantSummary.mockResolvedValue({
            client, charge: { amount: 1000, cycle: 'monthly', active: false }, next_invoice_date: null,
            balance: 0, overdue: false, last_receipt: null,
        });
        setup();
        expect(await screen.findByText('Paused')).toBeInTheDocument();
        expect(screen.getByText('Next invoice').nextElementSibling).toHaveTextContent('—');
    });

    it('with no charge shows a link to set up billing', async () => {
        billingAPI.tenantSummary.mockResolvedValue({ client, charge: null, next_invoice_date: null, balance: 0, overdue: false, last_receipt: null });
        setup();
        expect(await screen.findByText('No recurring charge')).toBeInTheDocument();
        expect(screen.getByRole('link', { name: 'Set up billing' })).toHaveAttribute('href', '/?tab=billing');
    });

    it('treats 404 as no billing customer', async () => {
        billingAPI.tenantSummary.mockRejectedValue({ response: { status: 404 } });
        setup();
        expect(await screen.findByText('No billing customer yet')).toBeInTheDocument();
    });
});
