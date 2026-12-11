import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowDown, ArrowLeft, ArrowUp, ChevronLeft, ChevronRight, Download, Search } from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { supabase } from '../../lib/supabase';
import { DashboardDateFilter, type DateSelection } from '../../components/dashboard/DashboardDateFilter';
import ClientBookingDrawer from '../../components/dashboard/ClientBookingDrawer';
import { buildClientDirectory, clientReport, clientReportCsv, type ClientBooking, type ClientRow } from '../../lib/clientMetrics';
import { countFormat, dashboardDate, dashboardRanges, kes, percentage, validDashboardDate } from '../../lib/dashboardMetrics';
import { cn } from '../../lib/utils';

const card = 'min-w-0 rounded-[10px] border border-gray-200 bg-white';
const control = 'h-9 min-w-0 rounded-md border border-gray-200 bg-white px-2.5 text-sm text-gray-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-700';
const compactNumber = new Intl.NumberFormat('en-KE', { notation: 'compact', maximumFractionDigits: 1 });
const pageSize = 15;
const fetchSize = 1000;
const shortDate = (value: string) => {
    const date = parseISO(value.slice(0, 10));
    return Number.isFinite(date.getTime()) ? format(date, 'd MMM yyyy') : value;
};
const money = (amount?: number) => amount === undefined ? '—' : kes.format(amount);

const columns = [
    { key: 'bookings', title: 'Total bookings' },
    { key: 'revenue', title: 'Total revenue' },
    { key: 'average', title: 'Average booking value' },
    { key: 'lastBooking', title: 'Last booking' },
] as const;
type SortKey = typeof columns[number]['key'];

function useClientDirectory() {
    const [attempt, setAttempt] = useState(0);
    const [state, setState] = useState<{ attempt: number; directory?: ReturnType<typeof buildClientDirectory>; error?: boolean }>();
    useEffect(() => {
        let active = true;
        async function load() {
            try {
                const rows: ClientBooking[] = [];
                const columns = 'id, guest_name, guest_contact, quotation_price, created_at, status, property_name, reference_number, check_in_date, check_out_date';
                let includeClientId = true;
                for (let offset = 0; active; offset += fetchSize) {
                    const fetchPage = (linked: boolean) => supabase.from('booking_vouchers')
                        .select(linked ? `${columns}, client_id` : columns)
                        .order('created_at', { ascending: false }).order('id').range(offset, offset + fetchSize - 1)
                        .overrideTypes<ClientBooking[], { merge: false }>();
                    let response = await fetchPage(includeClientId);
                    if (offset === 0 && (response.error?.code === '42703' || response.error?.code === 'PGRST204')) {
                        includeClientId = false;
                        response = await fetchPage(false);
                    }
                    const { data, error } = response;
                    if (error) throw error;
                    if (!active) return;
                    rows.push(...(data ?? []));
                    if (!data || data.length < fetchSize) break;
                }
                if (active) setState({ attempt, directory: buildClientDirectory(rows) });
            } catch (error) {
                if (!active) return;
                console.error('Unable to load client report:', error);
                setState({ attempt, error: true });
            }
        }
        void load();
        return () => { active = false; };
    }, [attempt]);
    const result = state?.attempt === attempt ? state : undefined;
    return { ...result, loading: !result, retry: () => setAttempt(value => value + 1) };
}

function Initials({ name }: { name: string }) {
    const parts = name.split(/\s+/);
    const initials = [parts[0], parts.length > 1 ? parts[parts.length - 1] : ''].map(part => Array.from(part)[0] ?? '').join('').toUpperCase();
    return <span aria-hidden="true" className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-gray-100 text-[10px] font-semibold text-gray-700">{initials}</span>;
}

function Skeleton({ className }: { className?: string }) {
    return <span aria-hidden="true" className={cn('block animate-pulse rounded bg-gray-100 motion-reduce:animate-none', className)} />;
}

function ClientChart({ rows, metric, loading }: { rows: ClientRow[]; metric: 'bookings' | 'revenue'; loading: boolean }) {
    const financial = metric === 'revenue';
    const title = financial ? 'Top Clients by Revenue' : 'Top Clients by Bookings';
    const entries = rows.flatMap(row => {
        const value = row[metric];
        return value === undefined ? [] : [{ id: row.id, name: row.name, value }];
    }).sort((a, b) => b.value - a.value || a.name.localeCompare(b.name)).slice(0, 10);
    const min = Math.min(0, ...entries.map(row => row.value));
    const max = Math.max(0, ...entries.map(row => row.value));
    const span = max - min || 1;
    const zero = -min / span * 100;
    const axis = financial ? (value: number) => `KES ${compactNumber.format(value)}` : countFormat.format;
    const ticks = min < 0 && max > 0 ? [min, 0, max]
        : max === min ? [0]
        : financial || max >= 2 ? [min, financial ? (min + max) / 2 : Math.round((min + max) / 2), max] : [min, max];
    return (
        <section aria-label={title} className={cn(card, 'p-3.5')}>
            <h2 className="mb-3 text-[15px] font-semibold text-gray-950">{title}</h2>
            {loading ? <Skeleton className="h-[294px] w-full" /> : entries.length ? (
                <div aria-label={title} role="region" tabIndex={0} className="overflow-x-auto pb-1">
                    <div className="min-w-[355px]">
                        <ol className="space-y-1">
                            {entries.map((entry, index) => {
                                const position = (entry.value - min) / span * 100;
                                const label = financial ? money(entry.value) : countFormat.format(entry.value);
                                return <li key={entry.id} tabIndex={0}
                                    className="group relative grid min-h-6 grid-cols-[minmax(0,1.15fr)_minmax(0,1.8fr)_7.5rem] items-center gap-2 rounded px-1 text-xs hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-700">
                                    <span className="truncate font-medium text-gray-800">{entry.name}</span>
                                    <span aria-hidden="true" className="relative block h-6">
                                        {ticks.map(tick => <span key={tick} className="absolute inset-y-0 border-l border-gray-100" style={{ left: `${(tick - min) / span * 100}%` }} />)}
                                        <span className={cn('absolute top-1/2 h-2 -translate-y-1/2 rounded-sm', financial ? 'bg-emerald-600/75' : 'bg-brand-500')}
                                            style={{ left: `${Math.min(position, zero)}%`, width: `${Math.abs(position - zero)}%` }} />
                                    </span>
                                    <span className="whitespace-nowrap text-right tabular-nums text-gray-700">{label}</span>
                                    <span aria-hidden="true" className={cn('pointer-events-none absolute left-1 z-10 hidden max-w-[95%] rounded-md border border-gray-200 bg-white px-2 py-1.5 text-gray-700 group-hover:block group-focus-visible:block',
                                        index === 0 ? 'top-full' : 'bottom-full')}>
                                        {entry.name} · {label}
                                    </span>
                                </li>;
                            })}
                        </ol>
                        <div aria-hidden="true" className="grid grid-cols-[minmax(0,1.15fr)_minmax(0,1.8fr)_7.5rem] gap-2 px-1">
                            <div className="col-start-2 relative mt-1 h-4 border-t border-gray-200 text-[10px] tabular-nums text-gray-600">
                                {ticks.map((tick, index) => <span key={tick} className={cn('absolute top-0.5 whitespace-nowrap', index === 0 ? 'translate-x-0' : index === ticks.length - 1 ? '-translate-x-full' : '-translate-x-1/2')}
                                    style={{ left: `${(tick - min) / span * 100}%` }}>{axis(tick)}</span>)}
                            </div>
                        </div>
                    </div>
                </div>
            ) : <p className="grid min-h-28 place-items-center text-center text-sm text-gray-600">{financial ? 'No recorded client revenue in this period.' : 'No identified clients in this period.'}</p>}
        </section>
    );
}

function Filter({ label, value, onChange, children }: { label: string; value: string; onChange: (value: string) => void; children: ReactNode }) {
    return <label><span className="sr-only">{label}</span>
        <select value={value} onChange={event => onChange(event.target.value)} className={control}>{children}</select>
    </label>;
}

export default function ClientsReport() {
    const { directory, loading, error, retry } = useClientDirectory();
    const [params] = useSearchParams();
    const [selection, setSelection] = useState<DateSelection>(() => {
        const from = params.get('from');
        const to = params.get('to');
        return validDashboardDate(from) && validDashboardDate(to) && from <= to
            ? { period: 'custom', custom: { start: from, end: to } } : { period: 'all' };
    });
    const [search, setSearch] = useState('');
    const [kind, setKind] = useState('');
    const [activity, setActivity] = useState('');
    const [sort, setSort] = useState<{ key: SortKey; order: 'ascending' | 'descending' }>({ key: 'bookings', order: 'descending' });
    const [page, setPage] = useState(1);
    const [selected, setSelected] = useState<ClientRow | null>(null);

    const today = dashboardDate.format(new Date());
    const range = selection.period === 'all' ? undefined : dashboardRanges(selection.period, new Date(), selection.custom).current;
    const start = range?.start;
    const end = range?.end;
    const report = useMemo(() => directory ? clientReport(directory, today, start && end ? { start, end } : undefined) : undefined,
        [directory, today, start, end]);
    const matching = useMemo(() => {
        const query = search.trim().toLowerCase();
        return (report?.rows ?? []).filter(client => (
            (!query || client.name.toLowerCase().includes(query) || client.contact.toLowerCase().includes(query)) &&
            (!kind || client.isRepeat === (kind === 'repeat')) &&
            (!activity || client.isActive === (activity === 'active'))
        )).sort((a, b) => {
            const left = a[sort.key];
            const right = b[sort.key];
            if (left === undefined || right === undefined) {
                if (left !== right) return left === undefined ? 1 : -1;
            } else if (left !== right) {
                const order = typeof left === 'number' && typeof right === 'number' ? left - right : String(left).localeCompare(String(right));
                return sort.order === 'ascending' ? order : -order;
            }
            return a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
        });
    }, [report, search, kind, activity, sort]);
    const pages = Math.max(1, Math.ceil(matching.length / pageSize));
    const safePage = Math.min(page, pages);
    const offset = (safePage - 1) * pageSize;
    const kpis = [
        ['Total Clients', report && countFormat.format(report.rows.length), ''],
        ['Average Revenue per Client', report && money(report.averageRevenue), ''],
        ['Active Clients', report && countFormat.format(report.active), 'Rolling 90 days'],
        ['Repeat Client Rate', report?.repeatRate === undefined ? '—' : percentage.format(report.repeatRate), ''],
    ];

    function exportReport() {
        if (!matching.length || loading) return;
        const csv = clientReportCsv(matching, range);
        const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8;' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = `clients_report_${range ? `${range.start}_to_${range.end}` : `all_time_${today}`}.csv`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    function sortBy(key: SortKey, toggle: boolean) {
        setSort(previous => ({ key, order: toggle && previous.key === key && previous.order === 'descending' ? 'ascending' : 'descending' }));
        setPage(1);
    }

    return (
        <div className="space-y-3 text-gray-900">
            <header className="flex flex-wrap items-start justify-between gap-3 pb-1">
                <div className="flex items-center gap-2">
                    <Link to="/reports" aria-label="Back to reports" className={cn(control, 'grid h-8 w-8 place-items-center px-0 hover:bg-gray-100')}>
                        <ArrowLeft aria-hidden="true" className="h-4 w-4" />
                    </Link>
                    <h1 className="text-[27px] font-semibold leading-tight tracking-tight">Top Clients</h1>
                </div>
                <div className="flex flex-wrap items-start gap-2">
                    <DashboardDateFilter selection={selection} current={range} allowAll onChange={next => {
                        setSelection(next);
                        setPage(1);
                        setSelected(null);
                    }} />
                    <button type="button" disabled={loading || !matching.length} onClick={exportReport}
                        className={cn(control, 'inline-flex items-center gap-1.5 font-medium hover:bg-gray-50 disabled:opacity-40')}>
                        <Download aria-hidden="true" className="h-4 w-4" /> Export Report
                    </button>
                </div>
            </header>

            {error ? <div role="alert" className={cn(card, 'flex flex-wrap items-center justify-between gap-2 p-4 text-sm')}>
                <p>Client data could not be loaded.</p>
                <button type="button" className={control} onClick={retry}>Retry</button>
            </div> : <div aria-busy={loading} className="space-y-3">
                {loading && <p role="status" className="sr-only">Loading client report</p>}
                <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                    {kpis.map(([label, value, note]) => <div key={label} className={cn(card, 'min-h-24 p-3.5')}>
                        <dt className="text-xs font-medium text-gray-600">{label}</dt>
                        <dd className="mt-1 break-words text-xl font-semibold tabular-nums text-gray-950">
                            {loading ? <Skeleton className="h-6 w-20" /> : value ?? '—'}
                        </dd>
                        {note && <dd className="mt-0.5 text-xs text-gray-600">{note}</dd>}
                    </div>)}
                </dl>
                {!!report?.unlinked && <p className="text-xs text-gray-600">
                    {countFormat.format(report.unlinked)} {report.unlinked === 1 ? 'booking is' : 'bookings are'} outside the client totals because the guest name or usable contact is missing.
                </p>}

                <div className="grid items-stretch gap-3 lg:grid-cols-2">
                    <ClientChart rows={report?.rows ?? []} metric="bookings" loading={loading} />
                    <ClientChart rows={report?.rows ?? []} metric="revenue" loading={loading} />
                </div>

                <section aria-label="Client performance" className={card}>
                    <div className="flex flex-wrap items-center justify-between gap-2 p-3">
                        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                            <h2 className="text-[15px] font-semibold text-gray-950">Client performance</h2>
                            <span aria-live="polite" className="text-xs text-gray-600">{loading ? 'Loading…' : `${countFormat.format(matching.length)} matching`}</span>
                        </div>
                        <div className="flex flex-wrap gap-2">
                            <label className="relative">
                                <span className="sr-only">Search clients</span>
                                <Search aria-hidden="true" className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-gray-500" />
                                <input type="search" value={search} placeholder="Search clients..." className={cn(control, 'w-44 pl-8')}
                                    onChange={event => { setSearch(event.target.value); setPage(1); }} />
                            </label>
                            <Filter label="Client type" value={kind} onChange={value => { setKind(value); setPage(1); }}>
                                <option value="">All client types</option><option value="repeat">Repeat</option><option value="first">First-time</option>
                            </Filter>
                            <Filter label="Booking activity in the rolling 90 days" value={activity} onChange={value => { setActivity(value); setPage(1); }}>
                                <option value="">All activity</option><option value="active">Active</option><option value="inactive">Inactive</option>
                            </Filter>
                            <Filter label="Sort by" value={sort.key} onChange={value => sortBy(value as SortKey, false)}>
                                {columns.map(column => <option key={column.key} value={column.key}>{column.title}</option>)}
                            </Filter>
                        </div>
                    </div>
                    <div role="region" aria-label="Client rankings table" tabIndex={0} className="overflow-x-auto border-t border-gray-200 [scrollbar-width:thin]">
                        <table className="w-full min-w-[760px] border-collapse text-sm">
                            <thead className="bg-gray-50 text-xs text-gray-600">
                                <tr>
                                    <th scope="col" className="py-2.5 pl-3 text-left font-medium">Rank</th>
                                    <th scope="col" className="px-3 py-2.5 text-left font-medium">Client name</th>
                                    {columns.map(column => <th key={column.key} scope="col" aria-sort={sort.key === column.key ? sort.order : 'none'}
                                        className="px-3 py-2.5 text-right font-medium">
                                        <button type="button" onClick={() => sortBy(column.key, true)}
                                            className="inline-flex items-center gap-1 whitespace-nowrap rounded-sm hover:text-gray-950 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-700">
                                            {column.title}
                                            {sort.key === column.key && (sort.order === 'descending' ? <ArrowDown aria-hidden="true" className="h-3 w-3" /> : <ArrowUp aria-hidden="true" className="h-3 w-3" />)}
                                        </button>
                                    </th>)}
                                    <th scope="col" className="px-3 py-2.5 text-right font-medium">Client type</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-100">
                                {loading ? Array.from({ length: 5 }, (_, index) => <tr key={index}><td colSpan={7} className="h-12 px-3"><Skeleton className="h-4 w-3/4" /></td></tr>)
                                    : matching.length ? matching.slice(offset, offset + pageSize).map((client, index) => <tr key={client.id}
                                        onClick={event => {
                                            event.currentTarget.querySelector('button')?.focus();
                                            setSelected(client);
                                        }} className="h-12 cursor-pointer hover:bg-gray-50">
                                        <td className="pl-3 text-xs tabular-nums text-gray-600">{String(offset + index + 1).padStart(2, '0')}</td>
                                        <th scope="row" className="min-w-36 px-3 py-2 text-left font-medium">
                                            <button type="button" onClick={event => { event.stopPropagation(); setSelected(client); }}
                                                className="flex items-center gap-2 rounded-sm text-left text-gray-950 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-700">
                                                <Initials name={client.name} /> <span>{client.name}</span>
                                            </button>
                                        </th>
                                        <td className="px-3 text-right tabular-nums">{countFormat.format(client.bookings)}</td>
                                        <td className="whitespace-nowrap px-3 text-right tabular-nums">{money(client.revenue)}</td>
                                        <td className="whitespace-nowrap px-3 text-right tabular-nums">{money(client.average)}</td>
                                        <td className="whitespace-nowrap px-3 text-right text-xs tabular-nums text-gray-600">{shortDate(client.lastBooking)}</td>
                                        <td className="whitespace-nowrap px-3 text-right text-xs font-medium text-gray-700">{client.isRepeat ? 'Repeat' : 'First-time'}</td>
                                    </tr>) : <tr><td colSpan={7} className="p-8 text-center text-sm text-gray-600">
                                        {search.trim() || kind || activity ? 'No clients match your filters.' : 'No identified clients in this period.'}
                                    </td></tr>}
                            </tbody>
                        </table>
                    </div>
                    <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-gray-200 p-3 text-xs text-gray-600">
                        <span>{matching.length ? `${offset + 1}–${Math.min(offset + pageSize, matching.length)} of ${countFormat.format(matching.length)} clients` : '0 clients'}</span>
                        <div className="flex items-center gap-2">
                            <button type="button" aria-label="Previous page" disabled={safePage === 1 || loading} onClick={() => setPage(safePage - 1)}
                                className={cn(control, 'grid h-8 w-8 place-items-center px-0 hover:bg-gray-50 disabled:opacity-40')}><ChevronLeft aria-hidden="true" className="h-4 w-4" /></button>
                            <span className="tabular-nums">{safePage} / {pages}</span>
                            <button type="button" aria-label="Next page" disabled={safePage === pages || loading} onClick={() => setPage(safePage + 1)}
                                className={cn(control, 'grid h-8 w-8 place-items-center px-0 hover:bg-gray-50 disabled:opacity-40')}><ChevronRight aria-hidden="true" className="h-4 w-4" /></button>
                        </div>
                    </footer>
                </section>
            </div>}
            <ClientBookingDrawer clientAnchorId={selected?.history[0]?.id} onClose={() => setSelected(null)} />
        </div>
    );
}
