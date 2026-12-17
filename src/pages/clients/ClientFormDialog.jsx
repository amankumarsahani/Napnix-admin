import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Button, Dialog, Field, Input, Select, Textarea } from '../../components/ui';

// API keys: company = company name, name = contact person (both may be set; one is enough).
const clientSchema = z.object({
    company: z.string().trim(),
    name: z.string().trim(),
    email: z.union([z.literal(''), z.string().trim().email('Invalid email')]),
    phone: z.string().optional(),
    address: z.string().optional(),
    industry: z.string().optional(),
    status: z.string().default('active'),
    billing_name: z.string().optional(),
    billing_address: z.string().optional(),
    state: z.string().optional(),
    state_code: z.string().regex(/^(\d{2})?$/, 'Use the 2-digit GST state code').optional(),
    gstin: z.string().regex(/^([0-9A-Za-z]{15})?$/, 'GSTIN is 15 characters').optional(),
}).refine(v => v.company || v.name, { message: 'Enter a company or contact name', path: ['company'] });

// clients.name is NOT NULL: a company-only client keeps the company as its name; no email is stored as NULL.
const toApi = v => ({ ...v, name: v.name || v.company, email: v.email || null });

const valuesFrom = client => ({
    company: client?.company || '',
    name: client?.name || '',
    email: client?.email || '',
    phone: client?.phone || '',
    address: client?.address || '',
    industry: client?.industry || '',
    status: client?.status || 'active',
    billing_name: client?.billing_name || '',
    billing_address: client?.billing_address || '',
    state: client?.state || '',
    state_code: client?.state_code || '',
    gstin: client?.gstin || '',
});

/** Create or edit a client. `client` = existing client, or null/{} for a new one. */
export default function ClientFormDialog({ open, onClose, client, onSubmit, saving }) {
    const editing = !!client?.id;
    return (
        <Dialog
            open={open}
            onClose={onClose}
            title={editing ? 'Edit client' : 'Add new client'}
            size="lg"
            footer={
                <>
                    <Button onClick={onClose} disabled={saving}>Cancel</Button>
                    <Button variant="primary" type="submit" form="client-form" loading={saving}>{editing ? 'Update client' : 'Create client'}</Button>
                </>
            }
        >
            {/* keyed: each open starts from this client's values */}
            {open && <ClientForm key={client?.id ?? 'new'} client={client} onSubmit={onSubmit} />}
        </Dialog>
    );
}

function ClientForm({ client, onSubmit }) {
    const { register, handleSubmit, formState: { errors } } = useForm({
        resolver: zodResolver(clientSchema),
        defaultValues: valuesFrom(client),
    });

    return (
        <form id="client-form" onSubmit={handleSubmit(v => onSubmit(toApi(v)))} noValidate className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Company name" error={errors.company?.message}>
                <Input {...register('company')} data-autofocus />
            </Field>
            <Field label="Contact name" error={errors.name?.message}>
                <Input {...register('name')} />
            </Field>
            <Field label="Email" error={errors.email?.message} hint="Needed to email invoices and reminders.">
                <Input type="email" {...register('email')} />
            </Field>
            <Field label="Phone">
                <Input type="tel" {...register('phone')} />
            </Field>
            <Field label="Industry">
                <Input {...register('industry')} />
            </Field>
            <Field label="Status">
                <Select {...register('status')}>
                    <option value="active">Active</option>
                    <option value="prospect">Prospect</option>
                    <option value="inactive">Inactive</option>
                </Select>
            </Field>
            <Field label="Address" className="sm:col-span-2">
                <Textarea rows={3} {...register('address')} />
            </Field>
            <h3 className="sm:col-span-2 text-sm font-semibold text-fg pt-2 border-t border-border">Billing</h3>
            <Field label="Billing name" hint="Shown on invoices. Defaults to the company name.">
                <Input {...register('billing_name')} />
            </Field>
            <Field label="GSTIN" error={errors.gstin?.message} hint="Leave empty for a plain Invoice with no GST.">
                <Input {...register('gstin')} />
            </Field>
            <Field label="State"><Input {...register('state')} /></Field>
            <Field label="State code" error={errors.state_code?.message} hint="2-digit GST state code, e.g. 07 for Delhi.">
                <Input inputMode="numeric" maxLength={2} {...register('state_code')} />
            </Field>
            <Field label="Billing address" className="sm:col-span-2">
                <Textarea rows={3} {...register('billing_address')} />
            </Field>
        </form>
    );
}
