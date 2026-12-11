import { useState, type FormEvent } from 'react';
import { CalendarDays } from 'lucide-react';
import { dashboardRanges, rangeLabel, validDashboardDate, type DashboardPeriod, type DateRange } from '../../lib/dashboardMetrics';
import { cn } from '../../lib/utils';

const periodOptions: { value: DashboardPeriod; label: string }[] = [
    { value: 'week', label: 'This week' },
    { value: 'month', label: 'This month' },
    { value: 'last-month', label: 'Last month' },
    { value: 'year', label: 'This year' },
    { value: 'last-year', label: 'Last year' },
    { value: 'custom', label: 'Custom date range' },
];
const inputStyle = 'h-9 min-w-0 rounded-md border border-gray-200 bg-white px-2.5 text-sm font-medium text-gray-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-700';
const linkStyle = 'shrink-0 text-xs font-medium text-brand-800 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-700';
export type DateSelection = { period: DashboardPeriod | 'all'; custom?: DateRange };

export function DashboardDateFilter({ selection, current, onChange, allowAll }: {
    selection: DateSelection;
    current?: DateRange;
    onChange: (selection: DateSelection) => void;
    allowAll?: boolean;
}) {
    const [editingCustom, setEditingCustom] = useState(false);
    const [draft, setDraft] = useState<DateRange>({ start: '', end: '' });
    const validDraft = validDashboardDate(draft.start) && validDashboardDate(draft.end) && draft.start <= draft.end;

    function applyRange(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!validDraft) return;
        onChange({ period: 'custom', custom: draft });
        setEditingCustom(false);
    }

    return (
        <div className="flex flex-col items-start gap-1.5 sm:items-end">
            <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-gray-600">{current ? rangeLabel(current) : null}</span>
                <label className="relative">
                    <CalendarDays aria-hidden="true" className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-gray-500" />
                    <span className="sr-only">Dashboard date range</span>
                    <select value={editingCustom ? 'custom' : selection.period} className={cn(inputStyle, 'w-[155px] pl-8')}
                        onChange={event => {
                            const period = event.target.value as DateSelection["period"];
                            if (period === 'custom') {
                                setDraft(selection.custom ?? current ?? dashboardRanges('month').current);
                                setEditingCustom(true);
                            } else {
                                setEditingCustom(false);
                                onChange({ period });
                            }
                        }}>
                        {allowAll && <option value="all">All time</option>}
                        {periodOptions.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
                    </select>
                </label>
                {selection.period === 'custom' && !editingCustom && <button type="button" className={linkStyle}
                    onClick={() => { if (current) setDraft(current); setEditingCustom(true); }}>Edit dates</button>}
            </div>
            {editingCustom && <form onSubmit={applyRange} className="flex flex-wrap items-end gap-2">
                <label className="grid gap-1 text-xs font-medium text-gray-600">From
                    <input required type="date" value={draft.start} max={draft.end || undefined} className={inputStyle}
                        onChange={event => setDraft({ ...draft, start: event.target.value })} />
                </label>
                <label className="grid gap-1 text-xs font-medium text-gray-600">To
                    <input required type="date" value={draft.end} min={draft.start || undefined} className={inputStyle}
                        onChange={event => setDraft({ ...draft, end: event.target.value })} />
                </label>
                <button type="submit" disabled={!validDraft} className="h-9 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground disabled:opacity-50">Apply</button>
                <button type="button" onClick={() => setEditingCustom(false)} className={cn(inputStyle, 'hover:bg-gray-50')}>Cancel</button>
            </form>}
        </div>
    );
}
