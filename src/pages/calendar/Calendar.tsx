import { useEffect, useId, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import {
    addMonths, addWeeks, eachDayOfInterval, endOfMonth, endOfWeek, format, isSameMonth,
    isSameYear, isToday, parseISO, startOfMonth, startOfWeek,
} from 'date-fns';
import { ChevronLeft, ChevronRight, Loader2, Plus, SlidersHorizontal } from 'lucide-react';
import { Link } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import type { BookingVoucher } from '../../types';
import ClientBookingDrawer from '../../components/dashboard/ClientBookingDrawer';
import { getCalendarEvents, type CalendarEvent, type Direction } from './calendarEvents';

const views = ['Month', 'Week', 'List'] as const;
type View = typeof views[number];

const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const defaultFilters = { arrival: true, departure: true, property: '', transport: '', status: '' };
const buttonStyle = 'inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-md px-2.5 text-xs font-medium text-gray-700 hover:bg-gray-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary';
const eventStyle = {
    arrival: 'border-emerald-500/70 bg-emerald-50/65 hover:bg-emerald-50',
    departure: 'border-rose-400 bg-rose-50/65 hover:bg-rose-50',
};

function dateKey(date: Date) {
    return format(date, 'yyyy-MM-dd');
}

function getDateRange(date: Date, view: View) {
    if (view === 'List') return { start: addMonths(date, -1), end: addMonths(date, 6) };
    if (view === 'Week') return { start: startOfWeek(date), end: endOfWeek(date) };
    return { start: startOfWeek(startOfMonth(date)), end: endOfWeek(endOfMonth(date)) };
}

function getPeriodLabel(date: Date, view: View) {
    if (view !== 'Week') return format(date, 'MMMM yyyy');
    const start = startOfWeek(date);
    const end = endOfWeek(date);
    if (isSameMonth(start, end)) return `${format(start, 'd')}–${format(end, 'd MMMM yyyy')}`;
    return `${format(start, isSameYear(start, end) ? 'd MMM' : 'd MMM yyyy')} – ${format(end, 'd MMM yyyy')}`;
}

function positionPopover(event: MouseEvent<HTMLButtonElement>, panel: HTMLDivElement | null) {
    if (!panel) return;
    const anchor = event.currentTarget.getBoundingClientRect();
    const width = Math.min(320, document.documentElement.clientWidth - 16);
    const below = window.innerHeight - anchor.bottom - 12;
    const above = anchor.top - 12;
    const openAbove = below < 240 && above > below;

    panel.style.width = `${width}px`;
    panel.style.left = `${Math.max(8, Math.min(anchor.right - width, document.documentElement.clientWidth - width - 8))}px`;
    panel.style.top = openAbove ? 'auto' : `${anchor.bottom + 4}px`;
    panel.style.bottom = openAbove ? `${window.innerHeight - anchor.top + 4}px` : 'auto';
    panel.style.maxHeight = `${Math.max(0, openAbove ? above : below)}px`;
}

const popoverStyle = 'fixed inset-auto m-0 overflow-y-auto overscroll-contain rounded-lg border border-gray-200 bg-white p-3 text-gray-900 shadow-subtle';

function BookingCard({ event, onOpen, compact = false }: {
    event: CalendarEvent;
    onOpen: (booking: BookingVoucher) => void;
    compact?: boolean;
}) {
    const { booking, direction, time, transport } = event;
    const TransportIcon = transport?.icon;
    const cancelled = booking.status === 'cancelled';
    const directionLabel = direction === 'arrival' ? 'Arrival' : 'Departure';
    const paymentLabel = booking.payment_status === 'completed' ? 'Paid' :
        booking.payment_status === 'discounted' ? 'Discounted' : 'Payment pending';
    return (
        <button
            type="button"
            onClick={() => onOpen(booking)}
            className={`block w-full min-w-0 rounded border-l-2 px-2 py-1.5 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary ${eventStyle[direction]} ${compact ? 'text-xs' : 'text-sm'}`}
            title={[booking.guest_name, booking.property_name, transport?.label, time].filter(Boolean).join(' · ')}
        >
            <span className={compact ? "sr-only" : "mb-0.5 block text-xs text-gray-600"}>{directionLabel}</span>
            <span className="flex min-w-0 items-baseline justify-between gap-1.5 leading-tight">
                <span className={`min-w-0 font-medium text-gray-900 ${compact ? 'truncate' : 'break-words'}`}>{booking.guest_name}</span>
                {time && <span className="shrink-0 text-[11px] tabular-nums text-gray-600">{time}</span>}
            </span>
            <span className={`mt-0.5 block text-xs leading-tight text-gray-600 ${compact ? 'truncate' : 'break-words'}`}>{booking.property_name}</span>
            {(transport || cancelled || !compact) && (
                <span className="mt-1 flex min-w-0 items-center gap-1 text-[11px] leading-tight text-gray-600">
                    {TransportIcon && <TransportIcon aria-hidden="true" className="h-3 w-3 shrink-0" />}
                    {transport && <span className={compact ? 'truncate' : 'min-w-0 break-words'}>{transport.label}</span>}
                    {(cancelled || !compact) && (
                        <span className="ml-auto shrink-0 text-[11px]">{cancelled ? 'Cancelled' : paymentLabel}</span>
                    )}
                </span>
            )}
        </button>
    );
}

function DayOverflow({ date, events, limit, onOpen }: {
    date: Date;
    events: CalendarEvent[];
    limit: number;
    onOpen: (booking: BookingVoucher) => void;
}) {
    const id = useId();
    const panel = useRef<HTMLDivElement>(null);
    const label = format(date, 'EEEE, d MMMM');
    return (
        <>
            <button type="button" popoverTarget={id} onClick={event => positionPopover(event, panel.current)}
                aria-label={`Show all bookings for ${label}`}
                className="mt-0.5 self-start rounded px-1.5 text-xs font-medium leading-5 text-gray-600 hover:bg-gray-100 hover:text-gray-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">
                +{events.length - limit} more
            </button>
            <div ref={panel} id={id} popover="auto" role="group" aria-label={label} className={popoverStyle}>
                <div className="mb-2 flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold">{label}</h3>
                    <Link to={`/bookings/new?checkIn=${dateKey(date)}`} className={buttonStyle} aria-label={`Add booking for ${label}`}>
                        <Plus aria-hidden="true" className="h-4 w-4" />
                    </Link>
                </div>
                <div className="space-y-1.5">
                    {events.map(event => <BookingCard key={`${event.booking.id}-${event.direction}`} event={event}
                        onOpen={booking => {
                            panel.current?.hidePopover();
                            onOpen(booking);
                        }} />)}
                </div>
            </div>
        </>
    );
}

function FilterSelect({ label, value, onChange, children }: {
    label: string;
    value: string;
    onChange: (value: string) => void;
    children: ReactNode;
}) {
    return (
        <label className="block text-xs font-medium text-gray-700">
            {label}
            <select value={value} onChange={event => onChange(event.target.value)}
                className="mt-1 block h-8 w-full rounded-md border border-gray-200 bg-white px-2 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">
                {children}
            </select>
        </label>
    );
}

export default function Calendar() {
    const [currentDate, setCurrentDate] = useState(() => new Date());
    const [view, setView] = useState<View>('Month');
    const [results, setResults] = useState<{ key: string; bookings: BookingVoucher[]; error: boolean }>();
    const [reload, setReload] = useState(0);
    const [filters, setFilters] = useState(defaultFilters);
    const [selectedBooking, setSelectedBooking] = useState<BookingVoucher | null>(null);
    const filterId = useId();
    const filterPanel = useRef<HTMLDivElement>(null);
    const { start, end } = getDateRange(currentDate, view);
    const startDate = dateKey(start);
    const endDate = dateKey(end);
    const requestKey = `${startDate}/${endDate}/${reload}`;
    const currentResults = results?.key === requestKey ? results : undefined;
    const loading = !currentResults;

    useEffect(() => {
        let active = true;

        async function load() {
            try {
                const bookings: BookingVoucher[] = [];
                const pageSize = 1000;
                for (let offset = 0; ; offset += pageSize) {
                    const { data, error } = await supabase.from('booking_vouchers')
                        .select('*, profiles(color, full_name)')
                        .lte('check_in_date', endDate)
                        .gte('check_out_date', startDate)
                        .order('check_in_date')
                        .order('id')
                        .range(offset, offset + pageSize - 1);
                    if (!active) return;
                    if (error) throw error;
                    bookings.push(...(data ?? []));
                    if (!data || data.length < pageSize) break;
                }
                setResults({ key: requestKey, bookings, error: false });
            } catch (error) {
                if (!active) return;
                console.error('Failed to fetch bookings:', error);
                setResults({ key: requestKey, bookings: [], error: true });
            }
        }

        void load();
        return () => { active = false; };
    }, [startDate, endDate, requestKey]);

    const events = useMemo(() => getCalendarEvents(currentResults?.bookings ?? [], startDate, endDate), [currentResults, startDate, endDate]);
    const allEvents = [...events.values()].flat();
    const properties = [...new Set(allEvents.map(event => event.booking.property_name).filter(Boolean))].sort();
    const transportMethods = [...new Set([
        'Flight', 'Train', 'Self Drive', 'Road Transfer',
        ...allEvents.flatMap(event => event.transport ? [event.transport.method] : []),
    ])];
    const visibleEvents = new Map([...events].map(([date, entries]) => [date, entries.filter(event =>
        filters[event.direction] &&
        (!filters.property || filters.property === event.booking.property_name) &&
        (!filters.transport || filters.transport === event.transport?.method) &&
        (!filters.status || filters.status === event.booking.status)
    )] as const).filter(([, entries]) => entries.length));
    const activeFilters = Number(!filters.arrival || !filters.departure) + Number(Boolean(filters.property)) +
        Number(Boolean(filters.transport)) + Number(Boolean(filters.status));
    const days = view === 'List' ? [] : eachDayOfInterval({ start, end });
    const dayLimit = view === 'Week' ? 5 : 2;
    const move = (direction: number) => setCurrentDate(date => view === 'Week' ? addWeeks(date, direction) : addMonths(date, direction));

    return (
        <section className="min-w-0 space-y-3">
            <header className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <h1 className="mr-1 text-xl font-semibold tracking-tight text-gray-950">Calendar</h1>
                <div className="flex items-center gap-1">
                    <button type="button" onClick={() => setCurrentDate(new Date())} className={`${buttonStyle} border border-gray-200 bg-white`}>Today</button>
                    <button type="button" onClick={() => move(-1)} className={`${buttonStyle} w-8 px-0`} aria-label={view === 'Week' ? 'Previous week' : 'Previous month'}>
                        <ChevronLeft aria-hidden="true" className="h-4 w-4" />
                    </button>
                    <button type="button" onClick={() => move(1)} className={`${buttonStyle} w-8 px-0`} aria-label={view === 'Week' ? 'Next week' : 'Next month'}>
                        <ChevronRight aria-hidden="true" className="h-4 w-4" />
                    </button>
                    <h2 aria-live="polite" className="ml-1 text-sm font-semibold text-gray-900">{getPeriodLabel(currentDate, view)}</h2>
                </div>
                <div className="flex min-w-0 flex-wrap items-center gap-2 sm:ml-auto">
                    <div aria-label="Calendar view" role="group" className="flex rounded-md border border-gray-200 bg-white p-0.5">
                        {views.map(option => <button key={option} type="button" aria-pressed={view === option} onClick={() => setView(option)}
                            className={`${buttonStyle} h-7 ${view === option ? 'bg-gray-100 font-semibold text-gray-950' : ''}`}>{option}</button>)}
                    </div>
                    <button type="button" popoverTarget={filterId} onClick={event => positionPopover(event, filterPanel.current)}
                        className={`${buttonStyle} border border-gray-200 bg-white`}>
                        <SlidersHorizontal aria-hidden="true" className="h-3.5 w-3.5" />
                        Filters{activeFilters > 0 && <span className="font-semibold text-brand-800">({activeFilters})</span>}
                    </button>
                    <div ref={filterPanel} id={filterId} popover="auto" role="group" aria-label="Calendar filters" className={popoverStyle}>
                        <div className="mb-2 flex items-center justify-between gap-2">
                            <h3 className="text-sm font-semibold">Filters</h3>
                            {activeFilters > 0 && <button type="button" className={buttonStyle} onClick={() => setFilters(defaultFilters)}>Clear filters</button>}
                        </div>
                        <div className="space-y-3">
                            <fieldset className="flex gap-4 text-sm">
                                <legend className="sr-only">Booking direction</legend>
                                {(['arrival', 'departure'] as Direction[]).map(direction => (
                                    <label key={direction} className="flex items-center gap-1.5 text-gray-700">
                                        <input type="checkbox" checked={filters[direction]} className="accent-brand-500"
                                            onChange={event => setFilters({ ...filters, [direction]: event.target.checked })} />
                                        {direction === 'arrival' ? 'Arrivals' : 'Departures'}
                                    </label>
                                ))}
                            </fieldset>
                            <FilterSelect label="Property" value={filters.property} onChange={property => setFilters({ ...filters, property })}>
                                <option value="">All properties</option>
                                {filters.property && !properties.includes(filters.property) && <option>{filters.property}</option>}
                                {properties.map(property => <option key={property}>{property}</option>)}
                            </FilterSelect>
                            <FilterSelect label="Transport method" value={filters.transport} onChange={transport => setFilters({ ...filters, transport })}>
                                <option value="">All transport methods</option>
                                {filters.transport && !transportMethods.includes(filters.transport) && <option>{filters.transport}</option>}
                                {transportMethods.map(method => <option key={method}>{method}</option>)}
                            </FilterSelect>
                            <FilterSelect label="Booking status" value={filters.status} onChange={status => setFilters({ ...filters, status })}>
                                <option value="">All booking statuses</option>
                                <option value="issued">Confirmed</option>
                                <option value="cancelled">Cancelled</option>
                            </FilterSelect>
                        </div>
                    </div>
                    <Link to="/bookings/new" className={`${buttonStyle} bg-primary text-primary-foreground hover:bg-primary/90`}>
                        <Plus aria-hidden="true" className="h-4 w-4" />
                        Add Booking
                    </Link>
                </div>
            </header>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-600">
                <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="h-2 w-2 rounded-sm bg-emerald-600/75" /> Arrival</span>
                <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="h-2 w-2 rounded-sm bg-rose-500/75" /> Departure</span>
                {loading && <span role="status" className="ml-auto inline-flex items-center gap-1.5"><Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin" /> Loading bookings</span>}
                {!loading && !currentResults?.error && view !== 'List' && activeFilters > 0 && !visibleEvents.size && (
                    <span role="status">No bookings match these filters.</span>
                )}
                {view === 'List' && <span className="ml-auto">{format(start, 'd MMM yyyy')} – {format(end, 'd MMM yyyy')}</span>}
            </div>

            <div aria-busy={loading} className="overflow-hidden rounded-lg border border-gray-200 bg-white">
                {currentResults?.error ? (
                    <div role="alert" className="flex min-h-32 flex-wrap items-center justify-center gap-2 p-4 text-sm text-gray-600">
                        Bookings could not be loaded.
                        <button type="button" onClick={() => setReload(value => value + 1)} className={`${buttonStyle} border border-gray-200`}>Retry</button>
                    </div>
                ) : view === 'List' ? (
                    visibleEvents.size ? (
                        <div className="divide-y divide-gray-200">
                            {[...visibleEvents].map(([date, entries]) => (
                                <section key={date} className="grid gap-2 px-3 py-3 sm:grid-cols-[9rem_minmax(0,1fr)] sm:px-4">
                                    <h3 className="text-sm font-semibold text-gray-800"><time dateTime={date} aria-current={isToday(parseISO(date)) ? 'date' : undefined}>
                                        {format(parseISO(date), 'EEE, d MMM yyyy')}
                                    </time></h3>
                                    <div className="grid gap-1.5 lg:grid-cols-2">
                                        {entries.map(event => <BookingCard key={`${event.booking.id}-${event.direction}`} event={event} onOpen={setSelectedBooking} />)}
                                    </div>
                                </section>
                            ))}
                        </div>
                    ) : (
                        <div className="grid min-h-32 place-items-center p-4 text-sm text-gray-600">
                            {loading ? 'Loading bookings…' : activeFilters ? 'No bookings match these filters.' : 'No arrivals or departures in this period.'}
                        </div>
                    )
                ) : (
                    <div className="overflow-x-auto" role="region" aria-label={`${view} calendar`} tabIndex={0}>
                        <div className="min-w-[720px]">
                            <div className="grid grid-cols-7 divide-x divide-gray-200 border-b border-gray-200 bg-gray-50/80">
                                {weekdays.map(day => <span key={day} className="py-1.5 pl-2 text-xs font-medium text-gray-600">{day}</span>)}
                            </div>
                            <div className="grid grid-cols-7 gap-px bg-gray-200">
                                {days.map(day => {
                                    const key = dateKey(day);
                                    const entries = visibleEvents.get(key) ?? [];
                                    const today = isToday(day);
                                    const outside = view === 'Month' && !isSameMonth(day, currentDate);
                                    const label = format(day, 'EEEE, d MMMM yyyy');
                                    return (
                                        <div key={key} className={`relative flex min-w-0 flex-col gap-1 p-1.5 ${view === 'Week' ? 'min-h-[24rem]' : 'min-h-28'} ${outside ? 'bg-gray-50' : 'bg-white'}`}>
                                            <time dateTime={key} aria-current={today ? 'date' : undefined} className={`grid h-5 w-5 place-items-center rounded-full text-xs font-medium tabular-nums ${today ? 'bg-primary text-primary-foreground' : outside ? 'text-gray-500' : 'text-gray-800'}`}>
                                                {format(day, 'd')}
                                            </time>
                                            {!loading && entries.length === 0 && !events.has(key) && (
                                                <Link to={`/bookings/new?checkIn=${key}`} aria-label={`Add booking for ${label}`}
                                                    className="group absolute inset-0 flex items-start justify-end p-1.5 hover:bg-brand-50/40 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary">
                                                    <Plus aria-hidden="true" className="h-4 w-4 text-gray-500 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100" />
                                                </Link>
                                            )}
                                            {entries.slice(0, dayLimit).map(event => <BookingCard key={`${event.booking.id}-${event.direction}`} event={event} onOpen={setSelectedBooking} compact />)}
                                            {entries.length > dayLimit && <DayOverflow date={day} events={entries} limit={dayLimit} onOpen={setSelectedBooking} />}
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    </div>
                )}
            </div>

            <ClientBookingDrawer initialBooking={selectedBooking} onClose={() => setSelectedBooking(null)} />
        </section>
    );
}
