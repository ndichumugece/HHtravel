import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { ArrowLeft, ChevronRight, Loader2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import SlideOver from '../ui/SlideOver';
import BookingDetailsPanel, { BookingDetailsHeader } from '../../pages/calendar/BookingDetailsPanel';
import { getBookingTransport } from '../../pages/calendar/calendarEvents';
import { bookingNights, bookingRoomTypes, formatTripDate, summarizeClientTrips, tripStatus, tripStatuses } from '../../lib/clientTrips';
import { bookingRevenue, countFormat, dashboardDate, kes } from '../../lib/dashboardMetrics';
import { supabase } from '../../lib/supabase';
import type { BookingVoucher } from '../../types';
import { cn } from '../../lib/utils';

const tabs = ['All trips', 'Upcoming', 'Past trips'] as const;
type Tab = typeof tabs[number];
const button = 'rounded-md text-sm font-medium text-gray-700 hover:text-brand-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-700';

function useHistory(anchorId: string | undefined) {
    const [retry, setRetry] = useState(0);
    const [result, setResult] = useState<{ key: string; rows?: BookingVoucher[]; error?: 'unavailable' | 'failed' }>();
    const key = `${anchorId ?? ''}/${retry}`;
    useEffect(() => {
        if (!anchorId) return;
        let active = true;

        async function load(id: string) {
            const rows: BookingVoucher[] = [];
            const pageSize = 500;
            try {
                for (let offset = 0; active; offset += pageSize) {
                    const { data, error } = await supabase.rpc('get_client_booking_history', { anchor_id: id })
                        .order('check_in_date', { ascending: false, nullsFirst: false }).order('id')
                        .range(offset, offset + pageSize - 1);
                    if (!active) return;
                    if (error) {
                        if (error.code === 'PGRST202' || error.code === '42883') {
                            setResult({ key, error: 'unavailable' });
                            return;
                        }
                        throw error;
                    }
                    rows.push(...(data ?? []));
                    if (!data || data.length < pageSize) break;
                }
                if (active) setResult({ key, rows });
            } catch (error) {
                if (!active) return;
                console.error('Unable to load client booking history:', error);
                setResult({ key, error: 'failed' });
            }
        }

        void load(anchorId);
        return () => { active = false; };
    }, [anchorId, key]);
    const current = result?.key === key ? result : undefined;
    return { ...current, loading: !!anchorId && !current, retry: () => setRetry(value => value + 1) };
}

function TripRow({ booking, today, onOpen }: { booking: BookingVoucher; today: string; onOpen: () => void }) {
    const status = tripStatuses[tripStatus(booking, today)];
    const nights = bookingNights(booking);
    const adults = booking.number_of_adults;
    const children = booking.number_of_children;
    const guests = Number.isFinite(adults) && Number.isFinite(children) ? adults + children : undefined;
    const roomTypes = bookingRoomTypes(booking);
    const dates = [formatTripDate(booking.check_in_date), formatTripDate(booking.check_out_date)].filter(Boolean).join(' – ');
    const transport = [...new Set([getBookingTransport(booking, true), getBookingTransport(booking, false)].flatMap(entry =>
        entry ? [entry.method === 'Flight' ? `Flight · ${entry.label}` : entry.label] : []
    ))].join(' / ');
    const value = booking.quotation_price == null ? undefined : Number(booking.quotation_price);
    return (
        <li>
            <button type="button" onClick={onOpen} className={cn(button, 'w-full px-2.5 py-3 text-left hover:bg-gray-50')}>
                <span className="flex items-start justify-between gap-2">
                    <span className="min-w-0 break-words font-semibold text-gray-950">{booking.property_name}</span>
                    <span className="flex shrink-0 items-center gap-1">
                        <span className={cn('rounded px-1.5 py-0.5 text-[11px] font-medium', status.color)}>{status.label}</span>
                        <ChevronRight aria-hidden="true" className="h-3.5 w-3.5 text-gray-500" />
                    </span>
                </span>
                <span className="mt-1 flex flex-wrap gap-x-2 gap-y-0.5 text-xs font-normal text-gray-600">
                    {dates && <span>{dates}</span>}
                    {nights !== undefined && <span>{countFormat.format(nights)} {nights === 1 ? 'night' : 'nights'}</span>}
                    {guests !== undefined && <span>{countFormat.format(guests)} {guests === 1 ? 'guest' : 'guests'}</span>}
                </span>
                {roomTypes.length > 0 && <span className="mt-1 block break-words text-xs font-normal text-gray-700">{roomTypes.join(', ')}</span>}
                {transport && <span className="mt-1 block break-words text-xs font-normal text-gray-700">{transport}</span>}
                <span className="mt-1 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-xs">
                    {booking.reference_number && <span className="break-all font-normal text-gray-600">{booking.reference_number}</span>}
                    {value !== undefined && Number.isFinite(value) && <span className="font-medium tabular-nums text-gray-900">{kes.format(value)}</span>}
                </span>
            </button>
        </li>
    );
}

type History = ReturnType<typeof summarizeClientTrips>;

function ProfileContent({ stats, anchor, today, tab, onTab, onTrip, limit, onMore }: {
    stats: History;
    anchor: BookingVoucher;
    today: string;
    tab: Tab;
    onTab: (tab: Tab) => void;
    onTrip: (booking: BookingVoucher) => void;
    limit: number;
    onMore: () => void;
}) {
    const trips = tab === 'Upcoming' ? stats.upcoming : tab === 'Past trips' ? stats.past : stats.trips;
    const linked = !!anchor.client_id;
    const priced = stats.trips.flatMap(booking => {
        const value = bookingRevenue(booking);
        return value === undefined ? [] : [value];
    });
    const pastProperties = [...new Set(stats.past.filter(booking => tripStatus(booking, today) === 'completed')
        .map(booking => booking.property_name).filter(Boolean))];
    const details = [
        ['Residency', stats.residency],
        ['Client since', formatTripDate(stats.since)],
        ['Email', stats.email],
        ['Phone', stats.phone],
        ['Client type', linked && stats.booked ? stats.booked > 1 ? 'Repeat client' : 'First-time client' : undefined],
        ['Most recent booking', formatTripDate(stats.latest)],
        ['Average booking value', stats.value !== undefined && priced.length ? kes.format(stats.value / priced.length) : undefined],
    ];
    return (
        <div className="space-y-4 py-4">
            <dl className="grid grid-cols-2 gap-x-3 gap-y-2">
                {details.map(([label, value]) => value && <div key={label} className="min-w-0">
                    <dt className="text-xs text-gray-600">{label}</dt><dd className="mt-0.5 break-words text-sm font-medium text-gray-950">{value}</dd>
                </div>)}
            </dl>
            <dl className="divide-y divide-gray-200 rounded-lg border border-gray-200">
                {([
                    [['Trips booked', countFormat.format(stats.booked)], ['Lifetime booking value', stats.value === undefined ? '—' : kes.format(stats.value)]],
                    [['Upcoming trips', countFormat.format(stats.upcoming.length)], ['Completed trips', countFormat.format(stats.completed)]],
                ] as const).map(row => <div key={row[0][0]} className="grid grid-cols-2 divide-x divide-gray-200">
                    {row.map(([label, value]) => <div key={label} className="min-w-0 px-3 py-2">
                        <dt className="text-xs text-gray-600">{label}</dt><dd className="break-words text-base font-semibold tabular-nums text-gray-950">{value}</dd>
                    </div>)}
                </div>)}
            </dl>
            {!linked && <p className="text-xs text-gray-600">This voucher has no verified client link. Only this booking is shown.</p>}
            {pastProperties.length > 0 && <p className="break-words text-xs text-gray-600"><span className="font-medium text-gray-900">Properties from past stays</span> · {pastProperties.join(', ')}</p>}
            <section aria-label="Booking history">
                <div className="mb-2 flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-gray-950">Booking history</h3>
                    <span className="text-xs text-gray-600">{countFormat.format(trips.length)} {trips.length === 1 ? 'trip' : 'trips'}</span>
                </div>
                <div role="group" aria-label="Filter booking history" className="flex flex-wrap gap-1 rounded-lg border border-gray-200 p-1">
                    {tabs.map(item => <button key={item} type="button" aria-pressed={item === tab} onClick={() => onTab(item)}
                        className={cn(button, 'px-2.5 py-1.5 text-xs hover:bg-gray-50', item === tab && 'bg-brand-50 text-brand-800')}>{item}</button>)}
                </div>
                {trips.length ? <ul className="mt-2 divide-y divide-gray-200">
                    {trips.slice(0, limit).map(booking => <TripRow key={booking.id} booking={booking} today={today} onOpen={() => onTrip(booking)} />)}
                </ul> : <p className="px-2 py-5 text-sm text-gray-600">{tab === 'Upcoming' ? 'No upcoming confirmed trips.' : tab === 'Past trips' ? 'No past trips.' : 'No trips available.'}</p>}
                {limit < trips.length && <button type="button" className={cn(button, 'mt-2 border border-gray-200 px-3 py-1.5')}
                    onClick={onMore}>Show more trips</button>}
            </section>
        </div>
    );
}

type View = { anchorId?: string; profile: boolean; started: boolean; trip?: BookingVoucher; tab: Tab; limit: number };
type DrawerProps = {
    initialBooking?: BookingVoucher | null;
    clientAnchorId?: string;
    onClose: () => void;
};

export default function ClientBookingDrawer({ initialBooking, clientAnchorId, onClose }: DrawerProps) {
    const anchorId = initialBooking?.id ?? clientAnchorId;
    const initial: View = { anchorId, profile: !initialBooking, started: !initialBooking, tab: 'All trips', limit: 15 };
    const [stored, setView] = useState<View>(initial);
    const view = stored.anchorId === anchorId ? stored : initial;
    const history = useHistory(view.started ? anchorId : undefined);
    const scroll = useRef<HTMLDivElement>(null);
    const profileScroll = useRef(0);
    const bookingScroll = useRef(0);
    const changingScreen = useRef(false);
    const back = useRef<HTMLButtonElement>(null);
    const clientName = useRef<HTMLDivElement>(null);
    const reduced = useReducedMotion();
    const today = dashboardDate.format(new Date());
    const stats = useMemo(() => history.rows ? summarizeClientTrips(history.rows, today) : undefined, [history.rows, today]);
    const anchor = history.rows?.find(row => row.id === anchorId) ?? initialBooking;
    const booking = view.trip ?? initialBooking;
    const screen = view.profile ? 'profile' : view.trip ? 'trip' : 'booking';

    useLayoutEffect(() => {
        if (!anchorId || !changingScreen.current) return;
        changingScreen.current = false;
        if (scroll.current) scroll.current.scrollTop = screen === 'profile' ? profileScroll.current : screen === 'booking' ? bookingScroll.current : 0;
        (back.current ?? clientName.current)?.focus({ preventScroll: true });
    }, [anchorId, screen]);

    function openProfile() {
        if (!view.started) {
            bookingScroll.current = scroll.current?.scrollTop ?? 0;
            profileScroll.current = 0;
        }
        changingScreen.current = true;
        setView({ ...view, profile: true, started: true, trip: undefined });
    }

    function openTrip(trip: BookingVoucher) {
        profileScroll.current = scroll.current?.scrollTop ?? 0;
        changingScreen.current = true;
        setView({ ...view, profile: false, trip });
    }

    function close() {
        setView({ anchorId: undefined, started: false, profile: true, tab: 'All trips', limit: 15 });
        profileScroll.current = 0;
        bookingScroll.current = 0;
        changingScreen.current = false;
        history.retry();
        onClose();
    }

    const title = view.profile ? 'Client Profile & Booking History' : 'Booking Details';
    const backLabel = view.trip ? 'Back to booking history' : view.profile && initialBooking ? 'Back to booking details' : undefined;
    return (
        <SlideOver open={!!anchorId} onClose={close} title={title} contentRef={scroll} header={anchorId && (
            <div className="space-y-2">
                {backLabel && <button type="button" ref={back} className={cn(button, 'flex items-center gap-1 text-xs')} onClick={() => {
                    if (view.trip) openProfile();
                    else {
                        profileScroll.current = scroll.current?.scrollTop ?? 0;
                        changingScreen.current = true;
                        setView({ ...view, profile: false });
                    }
                }}><ArrowLeft aria-hidden="true" className="h-3.5 w-3.5" /> {backLabel}</button>}
                {view.profile ? (
                    <div>
                        <p className="text-xs font-medium text-gray-600">Client profile</p>
                        <div tabIndex={-1} ref={clientName}>
                            <h3 className="mt-0.5 break-words text-lg font-semibold text-gray-950">{anchor?.guest_name || 'Booking history'}</h3>
                        </div>
                    </div>
                ) : booking && <div tabIndex={-1} ref={clientName}>
                    <BookingDetailsHeader booking={booking} onClient={openProfile} />
                </div>}
            </div>
        )}>
            {anchorId && <motion.div key={screen} initial={reduced ? false : { opacity: 0, x: view.profile ? 10 : -10 }}
                animate={{ opacity: 1, x: 0 }} transition={{ duration: reduced ? 0 : 0.22 }} className="min-w-0">
                {view.profile ? (
                    history.loading ? <p role="status" className="flex items-center gap-2 py-5 text-sm text-gray-600">
                        <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin motion-reduce:animate-none" /> Loading booking history…
                    </p> : history.error ? <div role="alert" className="space-y-2 py-5 text-sm text-gray-700">
                        <p>{history.error === 'unavailable' ? 'Booking history is unavailable until the client-linking migration is applied.' : 'Booking history could not be loaded.'}</p>
                        {history.error === 'failed' && <button type="button" className={cn(button, 'border border-gray-200 px-3 py-1.5')} onClick={history.retry}>Retry</button>}
                    </div> : stats && anchor && stats.trips.length ? (
                        <ProfileContent stats={stats} anchor={anchor} today={today} tab={view.tab}
                            onTab={tab => setView({ ...view, tab, limit: 15 })} onTrip={openTrip}
                            limit={view.limit} onMore={() => setView({ ...view, limit: view.limit + 15 })} />
                    ) : <p className="py-5 text-sm text-gray-600">No booking history is available to this account.</p>
                ) : booking && <>
                    <BookingDetailsPanel booking={booking} />
                    {clientAnchorId && <Link to={`/bookings/${booking.id}/edit`} className={cn(button, 'my-3 inline-flex border border-gray-200 px-3 py-1.5')}>Open booking voucher</Link>}
                </>}
            </motion.div>}
        </SlideOver>
    );
}
