import {
    addDays, differenceInCalendarDays, eachDayOfInterval, eachMonthOfInterval, eachWeekOfInterval,
    endOfMonth, endOfWeek, endOfYear, format, isValid, parseISO, startOfMonth, startOfWeek,
    startOfYear, subDays, subMonths, subYears,
} from 'date-fns';

export type DashboardPeriod = 'week' | 'month' | 'last-month' | 'year' | 'last-year' | 'custom';
export type DateRange = { start: string; end: string };

export const dashboardDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Africa/Nairobi' });
export const kes = new Intl.NumberFormat('en-KE', {
    style: 'currency', currency: 'KES', currencyDisplay: 'code', minimumFractionDigits: 0, maximumFractionDigits: 2,
});
export const countFormat = new Intl.NumberFormat('en-KE');
export const percentage = new Intl.NumberFormat('en-KE', { style: 'percent', maximumFractionDigits: 1 });

export function validDashboardDate(value: string | null): value is string {
    return !!value && /^\d{4}-\d{2}-\d{2}$/.test(value) && isValid(parseISO(value)) && value >= '0001-01-01';
}

const dayKey = (date: Date) => format(date, 'yyyy-MM-dd');
const rangeKeys = (start: Date, end: Date): DateRange => ({ start: dayKey(start), end: dayKey(end) });

export function rangeBoundaries(range: DateRange) {
    return {
        start: `${range.start}T00:00:00+03:00`,
        end: `${dayKey(addDays(parseISO(range.end), 1))}T00:00:00+03:00`,
    };
}

export function dashboardRanges(period: DashboardPeriod, now = new Date(), custom?: DateRange) {
    const today = parseISO(dashboardDate.format(now));
    const monday = { weekStartsOn: 1 } as const;
    switch (period) {
        case 'week': {
            const start = startOfWeek(today, monday);
            return { current: rangeKeys(start, today), previous: rangeKeys(subDays(start, 7), subDays(today, 7)) };
        }
        case 'month':
            return {
                current: rangeKeys(startOfMonth(today), today),
                previous: rangeKeys(startOfMonth(subMonths(today, 1)), subMonths(today, 1)),
            };
        case 'last-month': {
            const last = subMonths(today, 1);
            const earlier = subMonths(today, 2);
            return { current: rangeKeys(startOfMonth(last), endOfMonth(last)), previous: rangeKeys(startOfMonth(earlier), endOfMonth(earlier)) };
        }
        case 'last-year': {
            const last = subYears(today, 1);
            const earlier = subYears(today, 2);
            return { current: rangeKeys(startOfYear(last), endOfYear(last)), previous: rangeKeys(startOfYear(earlier), endOfYear(earlier)) };
        }
        case 'custom': {
            if (!custom) throw new Error('A custom range requires start and end dates.');
            const start = parseISO(custom.start);
            const length = differenceInCalendarDays(parseISO(custom.end), start) + 1;
            return { current: custom, previous: rangeKeys(subDays(start, length), subDays(start, 1)) };
        }
        case 'year':
            return {
                current: rangeKeys(startOfYear(today), today),
                previous: rangeKeys(startOfYear(subYears(today, 1)), subYears(today, 1)),
            };
    }
}

export interface DashboardBooking {
    created_at: string | null;
    quotation_price: number | string | null;
    status: string | null;
    lead_source: string | null;
    consultant_id: string | null;
    guest_name: string | null;
    property_name: string | null;
}

export type DashboardProfile = { id: string; full_name: string | null; role: string | null };
type Activity = { count: number; revenue: number; hasRevenue: boolean };
type RankedActivity = Activity & { name: string };
const emptyActivity = (): Activity => ({ count: 0, revenue: 0, hasRevenue: false });

function record(activity: Activity, value: number | undefined) {
    activity.count += 1;
    if (value !== undefined) {
        activity.revenue += value;
        activity.hasRevenue = true;
    }
}

function recordNamed(items: Map<string, RankedActivity>, key: string, name: string, value: number | undefined) {
    const item = items.get(key) ?? { name, ...emptyActivity() };
    record(item, value);
    items.set(key, item);
}

export function bookingRevenue(booking: Pick<DashboardBooking, 'status'> & { quotation_price?: DashboardBooking['quotation_price'] }) {
    if (booking.status !== 'issued' || booking.quotation_price == null) return undefined;
    if (typeof booking.quotation_price === 'string' && !booking.quotation_price.trim()) return undefined;
    const amount = Number(booking.quotation_price);
    return Number.isFinite(amount) ? amount : undefined;
}

function inRange(date: string, range: DateRange) {
    return date >= range.start && date <= range.end;
}

export function summarizeDashboard(bookings: DashboardBooking[], profiles: DashboardProfile[], current: DateRange, previous: DateRange) {
    const totals = emptyActivity();
    const comparison = emptyActivity();
    const bySource = new Map<string, number>();
    const byProperty = new Map<string, RankedActivity>();
    const byClient = new Map<string, RankedActivity>();
    const byConsultant = new Map<string, RankedActivity>();
    const names = new Map(profiles.map(profile => [profile.id, profile.full_name?.trim()]));
    const start = parseISO(current.start);
    const end = parseISO(current.end);
    const days = differenceInCalendarDays(end, start) + 1;
    const unit = days <= 35 ? 'day' : days <= 112 ? 'week' : 'month';
    const monday = { weekStartsOn: 1 } as const;
    const interval = { start, end };
    const dates = unit === 'day' ? eachDayOfInterval(interval) : unit === 'week' ? eachWeekOfInterval(interval, monday) : eachMonthOfInterval(interval);
    const chart = new Map(dates.map(date => {
        const key = dayKey(date);
        const bucketEnd = unit === 'day' ? date : unit === 'week' ? endOfWeek(date, monday) : endOfMonth(date);
        const first = date < start ? start : date;
        const last = bucketEnd > end ? end : bucketEnd;
        const label = unit === 'day' ? format(first, 'd MMM yyyy')
            : `${format(first, 'd MMM yyyy')} – ${format(last, 'd MMM yyyy')}`;
        return [key, { key, label, axisLabel: format(first, unit === 'month' ? (days > 366 ? "MMM ''yy" : 'MMM') : 'd MMM'), ...emptyActivity() }];
    }));

    for (const booking of bookings) {
        if (!booking.created_at) continue;
        const timestamp = parseISO(booking.created_at);
        if (!isValid(timestamp)) continue;
        const date = dashboardDate.format(timestamp);
        const value = bookingRevenue(booking);
        if (inRange(date, previous)) record(comparison, value);
        if (!inRange(date, current)) continue;

        record(totals, value);
        const bookingDay = parseISO(date);
        const bucket = chart.get(dayKey(unit === 'month' ? startOfMonth(bookingDay) : unit === 'week' ? startOfWeek(bookingDay, monday) : bookingDay));
        if (bucket) record(bucket, value);

        const source = booking.lead_source?.trim() || 'Unknown';
        bySource.set(source, (bySource.get(source) ?? 0) + 1);
        const property = booking.property_name?.trim();
        if (property) recordNamed(byProperty, property.toLowerCase(), property, value);
        const client = booking.guest_name?.trim();
        if (client) recordNamed(byClient, client.toLowerCase(), client, value);
        const consultantId = booking.consultant_id || '';
        recordNamed(byConsultant, consultantId, names.get(consultantId) || 'Unknown consultant', value);
    }

    const byCount = (a: RankedActivity, b: RankedActivity) => b.count - a.count || a.name.localeCompare(b.name);
    return {
        totals,
        comparison,
        leadTotal: [...bySource.values()].reduce((total, value) => total + value, 0),
        leadSources: [...bySource].map(([name, count]) => ({ name, count }))
            .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
        properties: [...byProperty.values()].sort(byCount).slice(0, 5),
        clients: [...byClient.values()].sort(byCount).slice(0, 4),
        consultants: [...byConsultant].map(([id, data]) => ({ id, ...data }))
            .sort((a, b) => b.revenue - a.revenue || byCount(a, b)),
        totalConsultants: profiles.filter(profile => profile.role === 'consultant').length,
        chart: [...chart.values()],
    };
}

export function rangeLabel(range: DateRange) {
    const start = format(parseISO(range.start), 'd MMM yyyy');
    return range.start === range.end ? start : `${start} – ${format(parseISO(range.end), 'd MMM yyyy')}`;
}
