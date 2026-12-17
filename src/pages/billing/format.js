import { inr } from '../tenants/detail/helpers';

export { inr };

const TONES = { draft: 'neutral', issued: 'info', partially_paid: 'warning', paid: 'success', void: 'danger' };

/** Invoice status -> Badge tone. */
export const statusTone = status => TONES[status] || 'neutral';

// Business dates are IST. Dates stay 'YYYY-MM-DD' strings; day arithmetic runs in UTC so no local timezone shifts it.
export const istToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
export const addDays = (ymd, n) => new Date(Date.parse(`${ymd}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
