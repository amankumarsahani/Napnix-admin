import toast from 'react-hot-toast';
import { Link } from 'react-router-dom';
import { apiError } from '../tenants/detail/helpers';

/** Error toast; a 409 carrying settings_url (billing settings incomplete) gets a link to the settings page. */
export function billingError(err, fallback) {
    const d = err?.response?.data;
    if (err?.response?.status === 409 && d?.settings_url) {
        toast.error(t => (
            <span>{d.error}. <Link to="/billing/settings" onClick={() => toast.dismiss(t.id)} className="underline font-medium">Open billing settings</Link></span>
        ), { duration: 8000 });
        return;
    }
    toast.error(apiError(err, fallback));
}

/** Backend 400 { error, field } -> { [field]: error }, for showing next to inputs. */
export const fieldError = err => {
    const d = err?.response?.data;
    return err?.response?.status === 400 && d?.field ? { [d.field]: d.error } : {};
};
