import { useId, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { clientsAPI } from '../../api';
import { Input, cx } from '../ui';

const label = c => c.name || c.company || `#${c.id}`;

/** Pick an existing client. No free-text commit: typed text that is not a chosen client is cleared on blur. */
export default function CustomerSelect({ value, onChange, required, ...rest }) {
    const listId = useId();
    const { data: clients = [] } = useQuery({
        queryKey: ['clients'],
        queryFn: async () => { const d = await clientsAPI.getAll({ limit: 1000 }); return Array.isArray(d) ? d : d.clients || []; },
        staleTime: 2 * 60 * 1000,
    });
    const selected = useMemo(() => clients.find(c => c.id === value) || null, [clients, value]);
    const [typed, setTyped] = useState(null); // null = not editing, show the selected client
    const text = typed ?? (selected ? label(selected) : '');
    const [open, setOpen] = useState(false);
    const [active, setActive] = useState(0);

    const matches = useMemo(() => {
        const q = text.trim().toLowerCase();
        const list = q && q !== (selected && label(selected).toLowerCase())
            ? clients.filter(c => `${c.name || ''} ${c.company || ''}`.toLowerCase().includes(q))
            : clients;
        return list.slice(0, 20);
    }, [clients, text, selected]);

    const pick = c => { setTyped(null); setOpen(false); onChange(c.id, c); };

    const onKeyDown = e => {
        if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setActive(i => Math.min(i + 1, matches.length - 1)); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(i => Math.max(i - 1, 0)); }
        else if (e.key === 'Enter' && open && matches[active]) { e.preventDefault(); pick(matches[active]); }
        else if (e.key === 'Escape' && open) { e.stopPropagation(); setOpen(false); }
    };

    return (
        <div className="relative">
            <Input
                {...rest}
                role="combobox"
                aria-expanded={open}
                aria-controls={listId}
                aria-autocomplete="list"
                aria-activedescendant={open && matches[active] ? `${listId}-${matches[active].id}` : undefined}
                autoComplete="off"
                required={required && !selected}
                value={text}
                placeholder="Search client"
                onChange={e => { setTyped(e.target.value); setOpen(true); setActive(0); if (selected) onChange(null, null); }}
                onFocus={() => setOpen(true)}
                // option uses onMouseDown (fires before blur), so blur can safely discard unmatched text
                onBlur={() => { setOpen(false); setTyped(null); }}
                onKeyDown={onKeyDown}
            />
            {open && (
                <ul id={listId} role="listbox" className="absolute z-20 mt-1 max-h-60 w-full overflow-auto rounded-sm border border-border bg-surface shadow-lg">
                    {matches.length === 0 && <li className="px-3 py-2 text-sm text-fg-muted">No matching client</li>}
                    {matches.map((c, i) => (
                        <li
                            key={c.id}
                            id={`${listId}-${c.id}`}
                            role="option"
                            aria-selected={i === active}
                            onMouseDown={e => { e.preventDefault(); pick(c); }}
                            onMouseEnter={() => setActive(i)}
                            className={cx('cursor-pointer px-3 py-2 text-sm', i === active ? 'bg-accent-soft text-fg' : 'text-fg')}
                        >
                            {c.name}{c.company && c.company !== c.name && <span className="text-fg-muted"> · {c.company}</span>}
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}
