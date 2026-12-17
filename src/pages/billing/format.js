import { inr } from '../tenants/detail/helpers';

export { inr };

const TONES = { draft: 'neutral', issued: 'info', partially_paid: 'warning', paid: 'success', void: 'danger' };

/** Invoice status -> Badge tone. */
export const statusTone = status => TONES[status] || 'neutral';
