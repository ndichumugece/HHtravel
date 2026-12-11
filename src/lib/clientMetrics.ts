import { format, parseISO, subDays } from 'date-fns';
import { bookingRevenue, dashboardDate, kes, type DateRange } from './dashboardMetrics';

export interface ClientBooking {
    id: string;
    client_id?: string | null;
    guest_name: string | null;
    guest_contact: string | null;
    property_name: string | null;
    reference_number: string | null;
    created_at: string | null;
    check_in_date: string | null;
    check_out_date: string | null;
    quotation_price: number | string | null;
    status: string | null;
}

function contactIdentifier(contact: string | null) {
    if (!contact) return undefined;
    const email = contact.match(/[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9-]+(?:\.[A-Z0-9-]+)+/i)?.[0];
    if (email) return `email:${email.toLowerCase()}`;

    // Treat the contact as a phone number only when the field contains phone punctuation and digits.
    const input = contact.trim();
    if (!/^\+?[\d\s().-]+$/.test(input)) return undefined;
    let digits = input.replace(/\D/g, '');
    if (digits.startsWith('00')) digits = digits.slice(2);
    if (/^0[17]\d{8}$/.test(digits)) digits = `254${digits.slice(1)}`;
    if (/^[17]\d{8}$/.test(digits)) digits = `254${digits}`;
    return digits.length >= 7 && digits.length <= 15 ? `phone:${digits}` : undefined;
}

const normalizeName = (name: string) => name.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();

type DatedBooking = ClientBooking & { bookedOn: string };
type Client = { id: string; name: string; contact: string; history: DatedBooking[] };

export function buildClientDirectory(bookings: ClientBooking[]) {
    const clients = new Map<string, Client>();
    const unlinked: string[] = [];

    for (const booking of bookings) {
        if (booking.status === 'cancelled' || !booking.created_at) continue;
        const date = new Date(booking.created_at);
        if (!Number.isFinite(date.getTime())) continue;
        const bookedOn = dashboardDate.format(date);
        const identifier = contactIdentifier(booking.guest_contact);
        const name = booking.guest_name?.trim();
        // A contact can be shared by several guests. A name alone cannot establish identity.
        if (!name || (!booking.client_id && (booking.client_id === null || !identifier))) {
            unlinked.push(bookedOn);
            continue;
        }
        const id = booking.client_id ?? JSON.stringify([identifier, normalizeName(name)]);
        const client = clients.get(id) ?? { id, name, contact: booking.guest_contact?.trim() || '', history: [] };
        client.history.push({ ...booking, bookedOn });
        clients.set(id, client);
    }
    for (const client of clients.values()) {
        client.history.sort((a, b) => Date.parse(b.created_at!) - Date.parse(a.created_at!) || a.id.localeCompare(b.id));
    }
    return { clients: [...clients.values()], unlinked };
}

function measure(bookings: ClientBooking[]) {
    let revenue: number | undefined;
    let pricedBookings = 0;
    for (const booking of bookings) {
        const amount = bookingRevenue(booking);
        if (amount !== undefined) {
            revenue = (revenue ?? 0) + amount;
            pricedBookings++;
        }
    }
    return { bookings: bookings.length, revenue, average: revenue === undefined ? undefined : revenue / pricedBookings };
}

export function clientReport(directory: ReturnType<typeof buildClientDirectory>, today: string, range?: DateRange) {
    const cutoff = format(subDays(parseISO(today), 89), 'yyyy-MM-dd');
    const inside = (date: string) => !range || (date >= range.start && date <= range.end);
    let active = 0;
    let repeat = 0;
    let revenue: number | undefined;
    const rows = directory.clients.flatMap(client => {
        const isActive = client.history.some(booking => booking.bookedOn >= cutoff && booking.bookedOn <= today);
        if (isActive) active++;
        const periodBookings = client.history.filter(booking => inside(booking.bookedOn));
        if (!periodBookings.length) return [];
        const amounts = measure(periodBookings);
        const isRepeat = client.history.filter(booking => !range || booking.bookedOn <= range.end).length > 1;
        if (isRepeat) repeat++;
        if (amounts.revenue !== undefined) revenue = (revenue ?? 0) + amounts.revenue;
        return [{ ...client, ...amounts, lastBooking: periodBookings[0].bookedOn, isActive, isRepeat }];
    });

    return {
        rows,
        active,
        repeatRate: rows.length ? repeat / rows.length : undefined,
        averageRevenue: revenue === undefined ? undefined : revenue / rows.length,
        unlinked: directory.unlinked.filter(inside).length,
    };
}

export type ClientRow = ReturnType<typeof clientReport>['rows'][number];

export function clientReportCsv(rows: ClientRow[], range?: DateRange) {
    const quote = (value: string | number) => {
        const plain = String(value);
        // Quoting alone does not prevent spreadsheets from evaluating pasted formulas.
        const safe = /^[\s]*[=+@-]|^[\t\r\n]/.test(plain) ? `'${plain}` : plain;
        return `"${safe.replace(/"/g, '""')}"`;
    };
    const header = ['Rank', 'Client name', 'Contact', 'Total bookings', 'Total revenue (KES)', 'Average booking value (KES)',
        'Last booking (EAT)', 'Client type', 'Activity (rolling 90 days)', 'Period start (EAT)', 'Period end (EAT)'];
    const money = (amount?: number) => amount === undefined ? '' : kes.format(amount);
    const data = rows.map((row, index) => [index + 1, row.name, row.contact, row.bookings, money(row.revenue), money(row.average),
        row.lastBooking, row.isRepeat ? 'Repeat' : 'First-time', row.isActive ? 'Active' : 'Inactive', range?.start ?? '', range?.end ?? '']);
    return [header, ...data].map(row => row.map(quote).join(',')).join('\r\n');
}
