import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowDown, ArrowLeft, ArrowUp, ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import {
    bookingRevenue, countFormat, dashboardRanges, kes, percentage, rangeBoundaries, validDashboardDate,
    type DashboardBooking, type DateRange,
} from '../../lib/dashboardMetrics';
import { DashboardDateFilter, type DateSelection } from '../../components/dashboard/DashboardDateFilter';
import SlideOver from '../../components/ui/SlideOver';
import { cn } from '../../lib/utils';

type PropertyBooking = Pick<DashboardBooking, 'created_at' | 'status' | 'quotation_price' | 'property_name' | 'guest_name'> & {
    id: string;
    reference_number: string | null;
    check_in_date: string | null;
    check_out_date: string | null;
};
type PropertyLocation = { name: string; location: string | null };
type SortKey = 'bookings' | 'revenue' | 'lastBooked';

const numberDate = new Intl.DateTimeFormat('en-KE', { timeZone: 'Africa/Nairobi', day: 'numeric', month: 'short', year: 'numeric' });
const inputStyle = 'h-9 min-w-0 rounded-md border border-gray-200 bg-white px-2.5 text-sm text-gray-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-700';
const surface = 'rounded-[10px] border border-gray-200 bg-white';
const keyFor = (name: string) => name.trim().toLowerCase();
const PAGE_SIZE = 1000;
const historyPageSize = 10;

interface PropertyRow {
    key: string;
    name: string;
    locations: string[];
    bookings: number;
    revenue: number | undefined;
    lastBooked: number;
    history: PropertyBooking[];
}

function summarize(bookings: PropertyBooking[], catalog: PropertyLocation[]) {
    const locationMap = new Map<string, Set<string>>();
    for (const property of catalog) {
        const location = property.location?.trim();
        if (!location) continue;
        const key = keyFor(property.name);
        const locations = locationMap.get(key) ?? new Set<string>();
        locations.add(location);
        locationMap.set(key, locations);
    }
    const grouped = new Map<string, PropertyRow>();
    let revenue: number | undefined;
    for (const booking of bookings) {
        const value = bookingRevenue(booking);
        if (value !== undefined) revenue = (revenue ?? 0) + value;
        const name = booking.property_name?.trim();
        if (!name) continue;
        const key = keyFor(name);
        const row = grouped.get(key) ?? {
            key, name, locations: [...(locationMap.get(key) ?? [])].sort(), bookings: 0, revenue: undefined, lastBooked: 0, history: [],
        };
        row.bookings++;
        if (value !== undefined) row.revenue = (row.revenue ?? 0) + value;
        const bookedAt = booking.created_at ? Date.parse(booking.created_at) : NaN;
        if (Number.isFinite(bookedAt)) row.lastBooked = Math.max(row.lastBooked, bookedAt);
        row.history.push(booking);
        grouped.set(key, row);
    }

    const properties = [...grouped.values()].sort((a, b) => b.bookings - a.bookings || a.name.localeCompare(b.name));
    return {
        properties,
        revenue,
        totalBookings: bookings.length,
        locations: [...new Set(properties.flatMap(row => row.locations))].sort(),
    };
}

function usePropertyPerformance(range?: DateRange) {
    const [attempt, setAttempt] = useState(0);
    const start = range?.start;
    const end = range?.end;
    const request = `${start ?? ''}/${end ?? ''}/${attempt}`;
    const [result, setResult] = useState<{ request: string; data?: ReturnType<typeof summarize>; error?: boolean }>();
    useEffect(() => {
        let active = true;

        async function fetchBookings() {
            const rows: PropertyBooking[] = [];
            const limits = start && end ? rangeBoundaries({ start, end }) : undefined;
            for (let offset = 0; active; offset += PAGE_SIZE) {
                let query = supabase.from('booking_vouchers')
                    .select('id, reference_number, property_name, guest_name, check_in_date, check_out_date, created_at, quotation_price, status');
                if (limits) query = query.gte('created_at', limits.start).lt('created_at', limits.end);
                const { data, error } = await query.order('created_at', { ascending: false, nullsFirst: false })
                    .order('id').range(offset, offset + PAGE_SIZE - 1);
                if (error) throw error;
                rows.push(...(data ?? []));
                if (!data || data.length < PAGE_SIZE) break;
            }
            return rows;
        }

        async function fetchLocations() {
            const rows: PropertyLocation[] = [];
            for (let offset = 0; active; offset += PAGE_SIZE) {
                const { data, error } = await supabase.from('properties').select('name, location').order('id')
                    .range(offset, offset + PAGE_SIZE - 1);
                if (error) {
                    console.error('Unable to load property locations:', error);
                    return [];
                }
                rows.push(...(data ?? []));
                if (!data || data.length < PAGE_SIZE) break;
            }
            return rows;
        }

        async function load() {
            try {
                const [bookings, locations] = await Promise.all([fetchBookings(), fetchLocations()]);
                if (active) setResult({ request, data: summarize(bookings, locations) });
            } catch (error) {
                if (!active) return;
                console.error('Unable to load property performance:', error);
                setResult({ request, error: true });
            }
        }

        void load();
        return () => { active = false; };
    }, [start, end, request]);

    const current = result?.request === request ? result : undefined;
    return { loading: !current, data: current?.data, error: current?.error, retry: () => setAttempt(value => value + 1) };
}

function formatStayDate(date: string) {
    const parsed = new Date(`${date.split('T')[0]}T12:00:00+03:00`);
    return Number.isFinite(parsed.getTime()) ? numberDate.format(parsed) : date;
}

function PropertyHistory({ property }: { property: PropertyRow }) {
    const [visible, setVisible] = useState(historyPageSize);
    return (
        <div className="space-y-4 py-4">
            <dl className="grid grid-cols-2 gap-3 border-b border-gray-200 pb-3">
                <div><dt className="text-xs text-gray-600">Bookings</dt><dd className="font-semibold tabular-nums">{countFormat.format(property.bookings)}</dd></div>
                <div><dt className="text-xs text-gray-600">Revenue</dt><dd className="font-semibold tabular-nums">{property.revenue === undefined ? '—' : kes.format(property.revenue)}</dd></div>
            </dl>
            <section aria-label="Booking history" className="space-y-2">
                <h3 className="text-sm font-semibold text-gray-950">Booking history</h3>
                <ul className="divide-y divide-gray-100">
                    {property.history.slice(0, visible).map(booking => {
                        const value = bookingRevenue(booking);
                        const dates = [booking.check_in_date, booking.check_out_date].filter((date): date is string => !!date).map(formatStayDate);
                        return <li key={booking.id}>
                            <Link to={`/bookings/${booking.id}/edit`} className="block rounded px-1.5 py-2.5 hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-700">
                                <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                                    <p className="text-sm font-medium text-gray-950">{booking.guest_name || booking.reference_number || 'Booking'}</p>
                                    {value !== undefined && <p className="text-xs tabular-nums text-gray-700">{kes.format(value)}</p>}
                                </div>
                                <p className="mt-1 text-xs text-gray-600">{[booking.reference_number, dates.join(' – '), booking.status === 'cancelled' ? 'Cancelled' : null].filter(Boolean).join(' · ')}</p>
                            </Link>
                        </li>;
                    })}
                </ul>
                {visible < property.history.length && <button type="button" onClick={() => setVisible(value => value + historyPageSize)}
                    className={cn(inputStyle, 'hover:bg-gray-50')}>Show more bookings</button>}
            </section>
        </div>
    );
}

const numericColumns = [
    { key: 'bookings', label: 'Total bookings' },
    { key: 'revenue', label: 'Total revenue' },
    { key: 'lastBooked', label: 'Last booked' },
] as const;

export default function TopBookedProperties() {
    const navigate = useNavigate();
    const [params] = useSearchParams();
    const [selection, setSelection] = useState<DateSelection>(() => {
        const from = params.get('from');
        const to = params.get('to');
        return validDashboardDate(from) && validDashboardDate(to) && from <= to
            ? { period: 'custom', custom: { start: from, end: to } }
            : { period: 'year' };
    });
    const range = selection.period === 'all' ? undefined : dashboardRanges(selection.period, new Date(), selection.custom).current;
    const { data, loading, error, retry } = usePropertyPerformance(range);
    const [search, setSearch] = useState('');
    const [location, setLocation] = useState('');
    const [sort, setSort] = useState<{ key: SortKey; order: 'ascending' | 'descending' }>({ key: 'bookings', order: 'descending' });
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(15);
    const [selected, setSelected] = useState<PropertyRow | null>(null);
    const scrollArea = useRef<HTMLDivElement>(null);

    const matching = useMemo(() => {
        const query = search.trim().toLowerCase();
        return (data?.properties ?? []).filter(property => property.key.includes(query) && (!location || property.locations.includes(location)))
            .sort((a, b) => {
                const left = a[sort.key];
                const right = b[sort.key];
                if (left === undefined || right === undefined) {
                    if (left !== right) return left === undefined ? 1 : -1;
                } else if (left !== right) {
                    return sort.order === 'descending' ? right - left : left - right;
                }
                return b.bookings - a.bookings || a.name.localeCompare(b.name);
            });
    }, [data, search, location, sort]);
    const pages = Math.max(1, Math.ceil(matching.length / pageSize));
    const currentPage = Math.min(page, pages);
    const offset = (currentPage - 1) * pageSize;
    useEffect(() => { if (scrollArea.current) scrollArea.current.scrollTop = 0; }, [currentPage, pageSize, search, location, sort]);
    const leader = data?.properties[0];
    const ranks = new Map(data?.properties.map((property, index) => [property.key, index + 1]));
    const hasRevenue = data?.revenue !== undefined;
    const showRevenue = loading || hasRevenue;
    const summary = [
        ['Total properties booked', data && countFormat.format(data.properties.length)],
        ['Total bookings', data && countFormat.format(data.totalBookings)],
        ['Most booked property', leader?.name],
        ['Total booking revenue', data?.revenue === undefined ? undefined : kes.format(data.revenue)],
    ];

    function heading(column: typeof numericColumns[number]) {
        return <th key={column.key} scope="col" aria-sort={sort.key === column.key ? sort.order : 'none'} className="px-3 py-2.5 text-right font-medium">
            <button type="button" onClick={() => {
                setSort(previous => ({ key: column.key, order: previous.key === column.key && previous.order === 'descending' ? 'ascending' : 'descending' }));
                setPage(1);
            }} className="inline-flex items-center gap-1 whitespace-nowrap rounded-sm hover:text-gray-950 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-700">
                {column.label}
                {sort.key === column.key && (sort.order === 'descending' ? <ArrowDown aria-hidden="true" className="h-3.5 w-3.5" /> : <ArrowUp aria-hidden="true" className="h-3.5 w-3.5" />)}
            </button>
        </th>;
    }

    return (
        <div className="space-y-3 text-gray-900">
            <header className="flex flex-wrap items-start justify-between gap-3 pb-1">
                <div className="flex min-w-0 items-center gap-2">
                    <button type="button" aria-label="Go back" onClick={() => navigate(-1)}
                        className={cn(inputStyle, 'grid h-8 w-8 shrink-0 place-items-center px-0 hover:bg-gray-100')}>
                        <ArrowLeft aria-hidden="true" className="h-4 w-4" />
                    </button>
                    <h1 className="text-[27px] font-semibold leading-tight tracking-tight">Top Booked Properties</h1>
                </div>
                <DashboardDateFilter selection={selection} current={range} allowAll onChange={next => {
                    setSelection(next);
                    setLocation('');
                    setPage(1);
                    setSelected(null);
                }} />
            </header>

            {error ? <div role="alert" className={cn(surface, 'flex flex-wrap items-center justify-between gap-3 p-4 text-sm')}>
                <p>Property performance could not be loaded.</p>
                <button type="button" className={inputStyle} onClick={retry}>Retry</button>
            </div> : <div className="space-y-3" aria-busy={loading}>
                {loading && <p role="status" className="sr-only">Loading property performance</p>}
                <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                    {summary.map(([label, value]) => <div key={label} className={cn(surface, 'min-h-[76px] min-w-0 px-3 py-2.5')}>
                        <dt className="text-xs font-medium text-gray-600">{label}</dt>
                        <dd className="mt-1 break-words text-lg font-semibold leading-tight tracking-tight tabular-nums">
                            {loading ? <span aria-hidden="true" className="block h-5 w-20 animate-pulse rounded bg-gray-100 motion-reduce:animate-none" /> : value ?? '—'}
                        </dd>
                    </div>)}
                </dl>

                <section aria-label="Property performance" className={surface}>
                    <div className="flex flex-wrap items-center justify-between gap-2 p-3">
                        <p className="text-sm font-medium text-gray-700" aria-live="polite">{loading ? 'Loading properties…' :
                            `${countFormat.format(matching.length)} ${matching.length === 1 ? 'property' : 'properties'}`}</p>
                        <div className="flex min-w-0 flex-wrap items-center gap-2">
                            <label className="relative">
                                <span className="sr-only">Search properties</span>
                                <Search aria-hidden="true" className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-gray-500" />
                                <input type="search" value={search} placeholder="Search properties..." className={cn(inputStyle, 'w-48 pl-8')}
                                    onChange={event => { setSearch(event.target.value); setPage(1); }} />
                            </label>
                            {((data?.locations.length ?? 0) > 0 || location) && <label>
                                <span className="sr-only">Filter by location</span>
                                <select value={location} className={cn(inputStyle, 'max-w-48')} onChange={event => { setLocation(event.target.value); setPage(1); }}>
                                    <option value="">All locations</option>
                                    {data?.locations.map(item => <option key={item}>{item}</option>)}
                                </select>
                            </label>}
                        </div>
                    </div>

                    <div ref={scrollArea} tabIndex={0} role="region" aria-label="Property rankings table" className="max-h-[min(65vh,620px)] overflow-auto border-t border-gray-200 [scrollbar-width:thin]">
                        <table className={cn('w-full border-separate border-spacing-0 text-sm', showRevenue ? 'min-w-[710px]' : 'min-w-[570px]')}>
                            <thead className="sticky top-0 z-10 bg-gray-50 text-xs text-gray-600">
                                <tr>
                                    <th scope="col" className="w-14 py-2.5 pl-3 text-left font-medium">Rank</th>
                                    <th scope="col" className="min-w-44 px-3 py-2.5 text-left font-medium">Property name</th>
                                    {heading(numericColumns[0])}
                                    <th scope="col" className="px-3 py-2.5 text-right font-medium">Booking share</th>
                                    {showRevenue && heading(numericColumns[1])}
                                    {heading(numericColumns[2])}
                                </tr>
                            </thead>
                            <tbody>
                                {loading ? Array.from({ length: 5 }, (_, index) => <tr key={index}><td colSpan={6} className="h-14 border-t border-gray-100 px-3">
                                    <span aria-hidden="true" className="block h-4 max-w-[75%] animate-pulse rounded bg-gray-100 motion-reduce:animate-none" />
                                </td></tr>) : matching.length === 0 ? <tr><td colSpan={showRevenue ? 6 : 5} className="px-3 py-10 text-center text-sm text-gray-600">
                                    {search.trim() || location ? 'No properties match your filters.' : 'No property bookings in this period.'}
                                </td></tr> : matching.slice(offset, offset + pageSize).map(property => {
                                    const ratio = property.bookings / (data?.totalBookings || 1);
                                    const first = property.key === leader?.key;
                                    const rank = ranks.get(property.key) ?? 0;
                                    return <tr key={property.key} onClick={() => setSelected(property)}
                                        className={cn('h-14 cursor-pointer transition-colors [&>*]:border-t [&>*]:border-gray-100', first ? 'bg-brand-50/65 hover:bg-brand-50' : 'hover:bg-gray-50')}>
                                        <td className={cn('pl-3 text-xs font-medium tabular-nums', first ? 'text-brand-800' : 'text-gray-600')}>{String(rank).padStart(2, '0')}</td>
                                        <th scope="row" className="px-3 py-2 text-left font-medium">
                                            <button type="button" onClick={event => { event.stopPropagation(); setSelected(property); }}
                                                className="rounded-sm text-left text-gray-950 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-700">{property.name}</button>
                                            {property.locations.length > 0 && <span className="block text-xs font-normal text-gray-600">{property.locations.join(', ')}</span>}
                                        </th>
                                        <td className="px-3 text-right font-medium tabular-nums">{countFormat.format(property.bookings)}</td>
                                        <td className="px-3 text-right text-xs tabular-nums">
                                            <span>{percentage.format(ratio)}</span>
                                            <span aria-hidden="true" className="ml-auto mt-1 block h-1.5 w-20 overflow-hidden rounded-full bg-gray-200/70">
                                                <span className="block h-full rounded-full bg-brand-500" style={{ width: `${ratio * 100}%` }} />
                                            </span>
                                        </td>
                                        {showRevenue && <td className="whitespace-nowrap px-3 text-right tabular-nums">{property.revenue === undefined ? '—' : kes.format(property.revenue)}</td>}
                                        <td className="whitespace-nowrap px-3 text-right text-xs tabular-nums text-gray-600">{property.lastBooked ? numberDate.format(property.lastBooked) : '—'}</td>
                                    </tr>;
                                })}
                            </tbody>
                        </table>
                    </div>

                    <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-gray-200 p-3 text-xs text-gray-600">
                        <span>{matching.length > 0 ? `${offset + 1}–${Math.min(offset + pageSize, matching.length)} of ${countFormat.format(matching.length)}` : ''}</span>
                        <div className="flex flex-wrap items-center gap-2">
                            <label className="flex items-center gap-1.5">Rows per page
                                <select className={cn(inputStyle, 'h-8 text-xs')} value={pageSize}
                                    onChange={event => { setPageSize(Number(event.target.value)); setPage(1); }}>
                                    {[10, 15, 25, 50].map(size => <option key={size}>{size}</option>)}
                                </select>
                            </label>
                            <button type="button" aria-label="Previous page" disabled={currentPage === 1 || loading}
                                onClick={() => setPage(currentPage - 1)} className={cn(inputStyle, 'grid h-8 w-8 place-items-center px-0 hover:bg-gray-50 disabled:opacity-40')}>
                                <ChevronLeft aria-hidden="true" className="h-4 w-4" />
                            </button>
                            <button type="button" aria-label="Next page" disabled={currentPage === pages || loading}
                                onClick={() => setPage(currentPage + 1)} className={cn(inputStyle, 'grid h-8 w-8 place-items-center px-0 hover:bg-gray-50 disabled:opacity-40')}>
                                <ChevronRight aria-hidden="true" className="h-4 w-4" />
                            </button>
                        </div>
                    </footer>
                </section>
            </div>}

            <SlideOver open={selected !== null} onClose={() => setSelected(null)} title={selected?.name ?? 'Property performance'}>
                {selected && <PropertyHistory key={selected.key} property={selected} />}
            </SlideOver>
        </div>
    );
}
