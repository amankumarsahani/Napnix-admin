import { describe, it, expect } from 'vitest';
import { fillAllocations, overAllocation } from '../allocate';

const open = [
    { id: 2, balance: 3000, invoice_date: '2026-12-01' },
    { id: 1, balance: 1000, invoice_date: '2026-11-01' },
];

describe('fillAllocations', () => {
    it('fills the oldest invoice first', () => {
        expect(fillAllocations(open, 2500)).toEqual({ allocations: [{ invoiceId: 1, amount: 1000 }, { invoiceId: 2, amount: 1500 }], credit: 0 });
    });
    it('keeps the remainder as credit', () => {
        expect(fillAllocations(open, 5000)).toEqual({ allocations: [{ invoiceId: 1, amount: 1000 }, { invoiceId: 2, amount: 3000 }], credit: 1000 });
    });
    it('stops when the amount runs out and rounds to paise', () => {
        expect(fillAllocations(open, 0.1 + 0.2)).toEqual({ allocations: [{ invoiceId: 1, amount: 0.3 }], credit: 0 });
    });
    it('treats a bad amount as zero', () => {
        expect(fillAllocations(open, NaN)).toEqual({ allocations: [], credit: 0 });
    });
});

describe('overAllocation', () => {
    const rows = [{ invoiceId: 1, amount: 1000 }, { invoiceId: 2, amount: 1600 }];
    it('flags a total above the amount', () => {
        expect(overAllocation(rows, 2500, open)).toMatch(/exceeds/i);
    });
    it('flags a row above that invoice balance', () => {
        expect(overAllocation([{ invoiceId: 1, amount: 1200 }], 2500, open)).toMatch(/balance/i);
    });
    it('passes a valid split', () => {
        expect(overAllocation(rows, 2600, open)).toBeNull();
    });
});
