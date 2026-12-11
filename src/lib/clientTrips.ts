import { differenceInCalendarDays, format, isValid, parseISO } from 'date-fns';
import type { BookingVoucher } from '../types';
import { bookingRevenue, dashboardDate } from './dashboardMetrics';

export const tripStatuses = {
    confirmed: { label: 'Confirmed', color: 'bg-emerald-50 text-emerald-800' },
    completed: { label: 'Completed', color: 'bg-gray-100 text-gray-700' },
    pending: { label: 'Pending', color: 'bg-amber-50 text-amber-800' },
    cancelled: { label: 'Cancelled', color: 'bg-rose-50 text-rose-800' },
    unspecified: { label: 'Status unavailable', color: 'bg-gray-100 text-gray-700' },
} as const;

export function tripStatus(booking: Pick<BookingVoucher, 'check_out_date'> & { status?: string | null }, today: string) {
    switch (booking.status?.trim().toLowerCase()) {
        case 'cancelled': return 'cancelled';
        case 'pending':
        case 'tentative': return 'pending';
        case 'completed': return 'completed';
        case 'confirmed':
        case 'issued':
            return isPastTrip(booking, today) ? 'completed' : 'confirmed';
        default: return 'unspecified';
    }
}

export function isPastTrip(booking: Pick<BookingVoucher, 'check_out_date'>, today: string) {
    return !!booking.check_out_date && booking.check_out_date.slice(0, 10) < today;
}

export function isUpcomingTrip(booking: BookingVoucher, today: string) {
    return tripStatus(booking, today) === 'confirmed' && !!booking.check_in_date && booking.check_in_date.slice(0, 10) >= today;
}

export function bookingNights(booking: BookingVoucher) {
    const nights = booking.number_of_nights ?? differenceInCalendarDays(parseISO(booking.check_out_date || ''), parseISO(booking.check_in_date || ''));
    return Number.isFinite(nights) && nights >= 0 ? nights : undefined;
}

export function bookingRoomTypes(booking: BookingVoucher) {
    const types = new Map<string, number>();
    for (const room of booking.room_details ?? []) {
        const type = room.room_type?.trim();
        if (type) types.set(type, (types.get(type) ?? 0) + 1);
    }
    const fallback = booking.room_type?.trim() || booking.package_type?.trim();
    if (!types.size && fallback) types.set(fallback, booking.number_of_rooms || 1);
    return Array.from(types, ([type, count]) => count > 1 ? `${count} × ${type}` : type);
}

export function formatTripDate(value?: string | null) {
    if (!value) return undefined;
    const date = parseISO(value);
    return isValid(date) ? format(date, 'd MMM yyyy') : undefined;
}

const emailPattern = /[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9-]+(?:\.[A-Z0-9-]+)+/i;
export function getClientContact(value?: string | null) {
    if (!value) return {};
    const email = value.match(emailPattern)?.[0];
    const remainder = (email ? value.replace(email, '') : value).trim();
    const phone = remainder.match(/(?:^|[^\w+])(\+?\d[\d\s().-]{5,}\d)(?!\w)/)?.[1];
    return { email, phone };
}

export function summarizeClientTrips(bookings: BookingVoucher[], today: string) {
    const unique = [...new Map(bookings.map(booking => [booking.id, booking])).values()];
    const trips = unique.sort((a, b) => (b.check_in_date ?? '').localeCompare(a.check_in_date ?? '') || a.id.localeCompare(b.id));
    const booked = trips.filter(booking => {
        const status = tripStatus(booking, today);
        return status === 'confirmed' || status === 'completed';
    });
    const byCreated = [...trips].sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? ''));
    let firstTime = Infinity;
    let latestTime = -Infinity;
    for (const booking of booked) {
        const time = booking.created_at ? Date.parse(booking.created_at) : NaN;
        if (!Number.isFinite(time)) continue;
        firstTime = Math.min(firstTime, time);
        latestTime = Math.max(latestTime, time);
    }
    const since = Number.isFinite(firstTime) ? dashboardDate.format(new Date(firstTime)) : undefined;
    const latest = Number.isFinite(latestTime) ? dashboardDate.format(new Date(latestTime)) : undefined;
    const contacts = byCreated.map(booking => getClientContact(booking.guest_contact));
    let value: number | undefined;
    for (const booking of booked) {
        const amount = bookingRevenue(booking);
        if (amount !== undefined) value = (value ?? 0) + amount;
    }

    return {
        trips,
        booked: booked.length,
        since,
        latest,
        value,
        upcoming: trips.filter(booking => isUpcomingTrip(booking, today)),
        past: trips.filter(booking => isPastTrip(booking, today) || tripStatus(booking, today) === 'completed'),
        completed: booked.filter(booking => tripStatus(booking, today) === 'completed').length,
        residency: byCreated.find(booking => booking.guest_nationality?.trim())?.guest_nationality?.trim(),
        email: contacts.find(contact => contact.email)?.email,
        phone: contacts.find(contact => contact.phone)?.phone,
    };
}
