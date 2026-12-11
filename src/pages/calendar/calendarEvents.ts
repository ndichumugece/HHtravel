import { Bus, Car, Plane, Train } from 'lucide-react';
import type { BookingVoucher } from '../../types';

export type Direction = 'arrival' | 'departure';

export interface CalendarEvent {
    booking: BookingVoucher;
    direction: Direction;
    date: string;
    time?: string;
    transport?: { method: string; label: string; icon?: typeof Plane };
}

export function isAirTravel(mode: string) {
    return /^(flying|flight|air|air travel)$/i.test(mode.trim());
}

export function getBookingTransport(booking: BookingVoucher, arrival: boolean): CalendarEvent['transport'] {
    const mode = (arrival ? booking.mode_of_transport : booking.departure_mode_of_transport)?.trim();
    const airline = (arrival ? booking.airline : booking.departure_airline)?.trim();
    if (mode ? isAirTravel(mode) : airline || (arrival && booking.flight_details)) {
        return { method: 'Flight', label: airline || 'Airline not specified', icon: Plane };
    }
    if (!mode) {
        const transfer = arrival ? booking.itinerary_details?.arrival_transfer : booking.itinerary_details?.departure_transfer;
        return transfer?.type ? { method: 'Road Transfer', label: transfer.type, icon: Car } : undefined;
    }
    if (/train|rail/i.test(mode)) return { method: 'Train', label: mode, icon: Train };
    if (/self.?drive/i.test(mode)) return { method: 'Self Drive', label: 'Self Drive', icon: Car };
    if (/bus|shuttle/i.test(mode)) return { method: 'Road Transfer', label: mode, icon: Bus };
    if (/road|transfer|car|taxi/i.test(mode)) return { method: 'Road Transfer', label: 'Road Transfer', icon: Car };
    return { method: mode, label: mode };
}

export function getCalendarEvents(bookings: BookingVoucher[], start: string, end: string) {
    const days = new Map<string, CalendarEvent[]>();
    for (const booking of bookings) {
        for (const direction of ['arrival', 'departure'] as const) {
            const arrival = direction === 'arrival';
            const date = (arrival ? booking.check_in_date : booking.check_out_date)?.split('T')[0];
            if (!date || date < start || date > end) continue;

            const events = days.get(date) ?? [];
            events.push({
                booking,
                direction,
                date,
                time: (arrival ? booking.arrival_time : booking.departure_time)?.replace(/^(\d{2}:\d{2}):00$/, '$1'),
                transport: getBookingTransport(booking, arrival),
            });
            days.set(date, events);
        }
    }

    for (const events of days.values()) {
        events.sort((first, second) => (first.time || '99').localeCompare(second.time || '99'));
    }
    return new Map([...days].sort(([first], [second]) => first.localeCompare(second)));
}
