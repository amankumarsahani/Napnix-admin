import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { ChargePanel } from '../BillingTab';

vi.mock('../../../../api', () => ({ billingAPI: {}, plansAPI: {}, tenantsAPI: {} }));
vi.mock('../../../billing/RecordPaymentDialog', () => ({ default: () => null }));

const summary = { client: { id: 9, name: 'Acme' }, charge: null };
const ui = plan => (
    <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter><ChargePanel summary={summary} tenant={{ id: 5 }} plan={plan} refresh={() => {}} /></MemoryRouter>
    </QueryClientProvider>
);

describe('ChargePanel setup', () => {
    it('prefills the amount from a plan that loads after the summary', () => {
        const { rerender } = render(ui(undefined));
        expect(screen.getByLabelText(/Amount per month/)).toHaveValue('');
        rerender(ui({ name: 'Growth', price_monthly: 999 }));
        expect(screen.getByLabelText(/Amount per month/)).toHaveValue('999');
    });
});
