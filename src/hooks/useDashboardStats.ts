import { useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import { rangeBoundaries, summarizeDashboard, type DashboardBooking, type DashboardProfile, type DateRange } from '../lib/dashboardMetrics';

const pageSize = 1000;

export function useDashboardStats(current: DateRange, previous: DateRange) {
    const { start, end } = current;
    const { start: previousStart, end: previousEnd } = previous;
    const [attempt, setAttempt] = useState(0);
    const request = `${start}/${end}/${previousStart}/${previousEnd}/${attempt}`;
    const [result, setResult] = useState<{
        request: string;
        stats?: ReturnType<typeof summarizeDashboard> & { pendingQuotes: number };
        error?: boolean;
    }>();
    const profilesRequest = useRef<Promise<DashboardProfile[]>>(undefined);

    useEffect(() => {
        let active = true;
        const bounds = rangeBoundaries({ start, end });
        const previousBounds = rangeBoundaries({ start: previousStart, end: previousEnd });

        async function fetchBookings() {
            const bookings: DashboardBooking[] = [];
            for (let offset = 0; active; offset += pageSize) {
                const { data, error } = await supabase.from('booking_vouchers')
                    .select('created_at, quotation_price, status, lead_source, consultant_id, guest_name, property_name')
                    .or(`and(created_at.gte.${previousBounds.start},created_at.lt.${previousBounds.end}),and(created_at.gte.${bounds.start},created_at.lt.${bounds.end})`)
                    .order('created_at').order('id').range(offset, offset + pageSize - 1);
                if (error) throw error;
                bookings.push(...(data ?? []));
                if (!data || data.length < pageSize) break;
            }
            return bookings;
        }

        async function fetchProfiles() {
            const profiles: DashboardProfile[] = [];
            for (let offset = 0; ; offset += pageSize) {
                const { data, error } = await supabase.from('profiles').select('id, full_name, role')
                    .order('id').range(offset, offset + pageSize - 1);
                if (error) throw error;
                profiles.push(...(data ?? []));
                if (!data || data.length < pageSize) return profiles;
            }
        }

        async function load() {
            try {
                profilesRequest.current ??= fetchProfiles().catch(error => {
                    profilesRequest.current = undefined;
                    throw error;
                });
                const [bookings, profiles, pending] = await Promise.all([
                    fetchBookings(),
                    profilesRequest.current,
                    supabase.from('quotation_vouchers').select('*', { count: 'exact', head: true })
                        .eq('booking_status', 'Tentative').gte('created_at', bounds.start).lt('created_at', bounds.end),
                ]);
                if (!active) return;
                if (pending.error) throw pending.error;
                setResult({
                    request,
                    stats: { ...summarizeDashboard(bookings, profiles, { start, end }, { start: previousStart, end: previousEnd }), pendingQuotes: pending.count ?? 0 },
                });
            } catch (error) {
                if (!active) return;
                console.error('Unable to load dashboard statistics:', error);
                setResult({ request, error: true });
            }
        }

        void load();
        return () => { active = false; };
    }, [request, start, end, previousStart, previousEnd]);

    return {
        loading: result?.request !== request,
        stats: result?.request === request ? result.stats : undefined,
        error: result?.request === request && result.error,
        retry: () => setAttempt(value => value + 1),
    };
}
