import { beforeEach, describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { billingAPI, tenantsAPI } from '../../../../api';
import BillingTab from '../BillingTab';
import TenantDetail from '../../TenantDetail';

vi.mock('../../../../api', () => {
    const api = methods => new Proxy(methods, { get: (t, k) => (t[k] ??= vi.fn(() => Promise.resolve({ data: [] }))) });
    return { billingAPI: api({}), plansAPI: api({}), tenantsAPI: api({}), default: api({}) };
});
vi.mock('../tenantSummary', () => ({ fetchTenantSummary: () => Promise.resolve(null) }));
vi.mock('../../../billing/RecordPaymentDialog', () => ({ default: () => null }));
vi.mock('../OverviewTab', () => ({ default: () => null }));

const tenant = { id: 5, name: 'Acme', slug: 'acme', status: 'active', process_status: 'running', assigned_port: 3001, db_name: 'nexcrm_acme' };
const show = (ui, path = '/tenants/5') => render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter initialEntries={[path]}><Routes><Route path="/tenants/:id" element={ui} /></Routes></MemoryRouter>
    </QueryClientProvider>
);
const inDialog = name => within(screen.getByRole('dialog')).getByRole('button', { name });

beforeEach(() => {
    vi.clearAllMocks();
    billingAPI.getSubscription.mockResolvedValue({ data: { status: 'active' } });
    tenantsAPI.getById.mockResolvedValue({ data: tenant });
});

describe('billing tab', () => {
    it('asks before pausing, and reloads the subscription when Razorpay refuses', async () => {
        billingAPI.pauseSubscription.mockRejectedValue(new Error('no'));
        show(<BillingTab tenant={tenant} />);
        fireEvent.click(await screen.findByRole('button', { name: 'Pause subscription' }));
        expect(billingAPI.pauseSubscription).not.toHaveBeenCalled();
        const loads = billingAPI.getSubscription.mock.calls.length;
        fireEvent.click(inDialog('Pause and suspend'));
        await waitFor(() => expect(billingAPI.pauseSubscription).toHaveBeenCalledWith(5));
        await waitFor(() => expect(billingAPI.getSubscription.mock.calls.length).toBeGreaterThan(loads));
    });

    it('asks before suspending, but saves other changes at once', async () => {
        show(<BillingTab tenant={tenant} />);
        const status = await screen.findByLabelText('Tenant status');
        const save = screen.getByRole('button', { name: 'Save billing changes' });
        fireEvent.change(status, { target: { value: 'suspended' } });
        fireEvent.click(save);
        expect(tenantsAPI.update).not.toHaveBeenCalled();
        fireEvent.click(inDialog('Suspend tenant'));
        await waitFor(() => expect(tenantsAPI.update).toHaveBeenCalledWith(5, expect.objectContaining({ status: 'suspended' })));
        fireEvent.change(status, { target: { value: 'trial' } });
        await waitFor(() => expect(save).toBeEnabled());
        fireEvent.click(save);
        await waitFor(() => expect(tenantsAPI.update).toHaveBeenLastCalledWith(5, expect.objectContaining({ status: 'trial' })));
    });

    it('says which payments change access', async () => {
        show(<BillingTab tenant={tenant} />);
        expect(await screen.findByText(/plan payment.*activates/i)).toBeInTheDocument();
        expect(screen.queryByText(/never change tenant access/)).toBeNull();
    });
});

describe('restart', () => {
    it('shows that it is working, and reloads the tenant after an error', async () => {
        let fail;
        tenantsAPI.restart.mockReturnValue(new Promise((_, reject) => { fail = reject; }));
        show(<TenantDetail />);
        fireEvent.click(await screen.findByRole('button', { name: 'Restart' }));
        fireEvent.click(inDialog('Restart'));
        await waitFor(() => expect(tenantsAPI.restart).toHaveBeenCalled());
        await waitFor(() => expect(screen.getByRole('button', { name: /Restart/, hidden: true })).toHaveAttribute('aria-busy', 'true'));
        const loads = tenantsAPI.getById.mock.calls.length;
        fail(new Error('no'));
        await waitFor(() => expect(tenantsAPI.getById.mock.calls.length).toBeGreaterThan(loads));
    });
});
