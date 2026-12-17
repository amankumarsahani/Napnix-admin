import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import CustomerSelect from '../CustomerSelect';

vi.mock('../../../api', () => ({
    clientsAPI: {
        getAll: vi.fn().mockResolvedValue({
            clients: [
                { id: 1, name: 'Verma Industries', company: 'Verma Industries Pvt' },
                { id: 2, name: 'Rahul', company: 'Verma Traders' },
                { id: 3, name: 'Acme', company: 'Acme Co' },
            ],
        }),
    },
}));

const setup = (props = {}) => {
    const onChange = vi.fn();
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={qc}><CustomerSelect value={null} onChange={onChange} {...props} /></QueryClientProvider>);
    return { onChange, input: screen.getByRole('combobox') };
};

describe('CustomerSelect', () => {
    it('lists matching clients and Enter selects the first', async () => {
        const { onChange, input } = setup();
        await userEvent.type(input, 'verm');
        expect(await screen.findAllByRole('option')).toHaveLength(2);
        await userEvent.keyboard('{Enter}');
        expect(onChange).toHaveBeenCalledWith(1, expect.objectContaining({ id: 1 }));
    });

    it('arrow down moves to the next option', async () => {
        const { onChange, input } = setup();
        await userEvent.type(input, 'verm');
        await screen.findAllByRole('option');
        await userEvent.keyboard('{ArrowDown}{Enter}');
        expect(onChange).toHaveBeenCalledWith(2, expect.objectContaining({ id: 2 }));
    });

    it('blur with text that is not a client clears the input and leaves value null', async () => {
        const { onChange, input } = setup();
        await userEvent.type(input, 'zzz');
        fireEvent.blur(input);
        expect(input).toHaveValue('');
        expect(onChange).not.toHaveBeenCalledWith(expect.any(Number), expect.anything());
    });

    it('Escape closes the list', async () => {
        const { input } = setup();
        await userEvent.type(input, 'verm');
        await screen.findAllByRole('option');
        await userEvent.keyboard('{Escape}');
        expect(screen.queryByRole('listbox')).toBeNull();
    });
});
