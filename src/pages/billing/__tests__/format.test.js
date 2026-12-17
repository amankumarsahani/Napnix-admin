import { describe, it, expect } from 'vitest';
import { fyList, fyOf, monthRange, monthToDate } from '../format';

describe('billing format helpers', () => {
    it('monthToDate runs from the 1st to today', () => {
        expect(monthToDate('2026-12-17')).toEqual({ from: '2026-12-01', to: '2026-12-17' });
    });
    it('fyOf switches on 1 April', () => {
        expect(fyOf('2027-03-31')).toBe('26-27');
        expect(fyOf('2027-04-01')).toBe('27-28');
    });
    it('fyList gives current FY and 2 previous', () => {
        expect(fyList('2026-12-17')).toEqual(['26-27', '25-26', '24-25']);
        expect(fyList('2027-01-05')).toEqual(['26-27', '25-26', '24-25']);
    });
    it('monthRange uses first and last day', () => {
        expect(monthRange('2026-11', '2027-02')).toEqual({ from: '2026-11-01', to: '2027-02-28' });
        expect(monthRange('2028-02', '2028-02').to).toBe('2028-02-29');
    });
});
