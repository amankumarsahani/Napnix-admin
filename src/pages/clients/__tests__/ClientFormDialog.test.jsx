import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ClientFormDialog from '../ClientFormDialog';

const apiClient = { id: 3, name: 'Asha', company: 'Asha Traders', email: null, phone: '', status: 'active' };

describe('ClientFormDialog', () => {
    it('prefills names from the API keys and saves billing fields without retyping them or an email', async () => {
        const onSubmit = vi.fn();
        render(<ClientFormDialog open client={apiClient} onClose={() => {}} onSubmit={onSubmit} />);
        expect(screen.getByLabelText('Company name')).toHaveValue('Asha Traders');
        expect(screen.getByLabelText('Contact name')).toHaveValue('Asha');
        await userEvent.type(screen.getByLabelText('GSTIN'), '03AAAAA0000A1Z5');
        await userEvent.click(screen.getByRole('button', { name: 'Update client' }));
        await waitFor(() => expect(onSubmit).toHaveBeenCalled());
        expect(onSubmit.mock.calls[0][0]).toMatchObject({ company: 'Asha Traders', name: 'Asha', email: null, gstin: '03AAAAA0000A1Z5' });
    });

    it('a company-only client is saved with the company as its name; no names at all is refused', async () => {
        const onSubmit = vi.fn();
        render(<ClientFormDialog open client={{}} onClose={() => {}} onSubmit={onSubmit} />);
        await userEvent.click(screen.getByRole('button', { name: 'Create client' }));
        expect(await screen.findByText('Enter a company or contact name')).toBeInTheDocument();
        expect(onSubmit).not.toHaveBeenCalled();
        await userEvent.type(screen.getByLabelText('Company name'), 'Bala Foods');
        await userEvent.click(screen.getByRole('button', { name: 'Create client' }));
        await waitFor(() => expect(onSubmit).toHaveBeenCalled());
        expect(onSubmit.mock.calls[0][0]).toMatchObject({ company: 'Bala Foods', name: 'Bala Foods', email: null });
    });
});
