import { billingAPI } from '../../../api';

// 404 = the tenant has no linked customer yet: that is a state, not an error
export const fetchTenantSummary = id => billingAPI.tenantSummary(id).catch(e => {
    if (e?.response?.status === 404) return null;
    throw e;
});
