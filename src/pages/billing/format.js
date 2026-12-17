import { inr } from '../tenants/detail/helpers';

export { inr };

const TONES = { draft: 'neutral', issued: 'info', partially_paid: 'warning', paid: 'success', void: 'danger' };

/** Invoice status -> Badge tone. */
export const statusTone = status => TONES[status] || 'neutral';

// Business dates are IST. Dates stay 'YYYY-MM-DD' strings; day arithmetic runs in UTC so no local timezone shifts it.
export const istToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
export const addDays = (ymd, n) => new Date(Date.parse(`${ymd}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

/** FY label ('26-27', 1 Apr to 31 Mar) of a 'YYYY-MM-DD' string. */
export const fyOf = ymd => {
    const y = Number(ymd.slice(0, 4)), start = Number(ymd.slice(5, 7)) >= 4 ? y : y - 1;
    return `${String(start).slice(-2)}-${String(start + 1).slice(-2)}`;
};

/** Current FY and the 2 before it, newest first. */
export const fyList = (today = istToday()) => {
    const s = Number(fyOf(today).slice(0, 2));
    return [0, 1, 2].map(i => `${String(s - i).padStart(2, '0')}-${String(s - i + 1).padStart(2, '0')}`);
};

/** 'YYYY-MM' from/to months -> { from: first day, to: last day } as 'YYYY-MM-DD'. */
export const monthRange = (fromMonth, toMonth) => {
    const [y, m] = toMonth.split('-').map(Number);
    return { from: `${fromMonth}-01`, to: new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10) };
};

/** { from: first day of the month of `today`, to: today } for a 'YYYY-MM-DD' string. */
export const monthToDate = (today = istToday()) => ({ from: `${today.slice(0, 7)}-01`, to: today });
