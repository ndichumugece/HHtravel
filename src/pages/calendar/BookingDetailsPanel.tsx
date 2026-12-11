import { useState, type ReactNode } from 'react';
import { ArrowRight, ChevronRight, Plane } from 'lucide-react';
import type { BookingVoucher, FlightLegDetails, TransferDetails } from '../../types';

import { isAirTravel } from './calendarEvents';

import { bookingNights, bookingRoomTypes, formatTripDate, tripStatus, tripStatuses } from '../../lib/clientTrips';
import { dashboardDate } from '../../lib/dashboardMetrics';

function dateAndTime(date?: string, time?: string) {
    return [formatTripDate(date), time?.replace(/^(\d{2}:\d{2}):00$/, '$1')].filter(Boolean).join(' · ');
}

export function BookingDetailsHeader({ booking, onClient }: { booking: BookingVoucher; onClient?: () => void }) {
    const status = tripStatuses[tripStatus(booking, dashboardDate.format(new Date()))];
    return (
        <div className="flex items-start gap-3">
            <div aria-hidden="true" className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-primary/10 text-sm font-semibold text-gray-900">
                {booking.guest_name.trim().charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0">
                <h3 className="break-words text-lg font-semibold leading-tight text-gray-950">
                    {onClient ? <button type="button" onClick={onClient}
                        className="inline-flex max-w-full items-center gap-1 rounded text-left hover:text-brand-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-700">
                        <span className="min-w-0 break-words">{booking.guest_name}</span>
                        <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0 text-gray-500" />
                    </button> : booking.guest_name}
                </h3>
                {booking.guest_nationality && <p className="mt-1 text-sm text-gray-600">{booking.guest_nationality}</p>}
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                    <span className={`rounded-md px-2 py-1 font-medium ${status.color}`}>
                        {status.label}
                    </span>
                    {booking.reference_number && <span className="break-all text-gray-600">{booking.reference_number}</span>}
                </div>
            </div>
        </div>
    );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
    return (
        <section className="space-y-3 border-b border-gray-200 py-4 last:border-b-0">
            <h4 className="text-sm font-semibold text-gray-900">{title}</h4>
            {children}
        </section>
    );
}

function Detail({ label, value }: { label: string; value?: ReactNode }) {
    if (!value) return null;
    return (
        <div className="min-w-0">
            <dt className="text-xs text-gray-600">{label}</dt>
            <dd className="mt-0.5 whitespace-pre-line break-words text-sm font-medium text-gray-900">{value}</dd>
        </div>
    );
}

function AirlineLogo({ url }: { url?: string }) {
    const [failed, setFailed] = useState(false);
    return url && /^https?:\/\//i.test(url) && !failed ? (
        <img src={url} alt="" referrerPolicy="no-referrer" onError={() => setFailed(true)} className="h-8 w-8 shrink-0 rounded object-contain" />
    ) : (
        <Plane aria-hidden="true" className="h-4 w-4 shrink-0 text-gray-500" />
    );
}

function Flight({ label, airline, leg, departure, arrival }: {
    label: string;
    airline?: string;
    leg?: FlightLegDetails;
    departure: string;
    arrival: string;
}) {
    return (
        <div className="rounded-lg border border-gray-200">
            <div className="px-3 py-2.5">
                <p className="text-xs font-medium text-gray-600">{label}</p>
                <div className="mt-1 flex items-center gap-2">
                    <AirlineLogo key={leg?.airline_logo_url} url={leg?.airline_logo_url} />
                    <p className="min-w-0 flex-1 break-words text-sm font-semibold text-gray-950">{airline?.trim() || 'Airline not recorded'}</p>
                    {leg?.flight_number && <span className="max-w-[40%] break-words text-xs font-medium text-gray-600">{leg.flight_number}</span>}
                </div>
            </div>
            {(leg?.departure_airport || leg?.arrival_airport || departure || arrival) && (
                <dl className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-start gap-2 border-t border-dashed border-gray-200 px-3 py-2.5">
                    <Detail label="Departure" value={<>{leg?.departure_airport}<span className="block text-xs font-normal text-gray-600">{departure}</span>{!leg?.departure_airport && !departure && '—'}</>} />
                    <ArrowRight aria-hidden="true" className="mt-4 h-4 w-4 text-gray-400" />
                    <Detail label="Arrival" value={<>{leg?.arrival_airport}<span className="block text-xs font-normal text-gray-600">{arrival}</span>{!leg?.arrival_airport && !arrival && '—'}</>} />
                </dl>
            )}
        </div>
    );
}

function Transfer({ label, transfer }: { label: string; transfer?: TransferDetails }) {
    if (!Object.values(transfer ?? {}).some(value => value?.trim())) return null;
    return (
        <div className="space-y-2">
            <p className="text-sm font-semibold text-gray-900">{label}</p>
            <dl className="grid grid-cols-2 gap-2">
                <Detail label="Transfer type" value={transfer?.type} />
                <Detail label="Pickup location" value={transfer?.pickup_location} />
                <Detail label="Pickup time (local)" value={dateAndTime(undefined, transfer?.pickup_time)} />
                <Detail label="Destination" value={transfer?.destination} />
                {transfer?.instructions && <div className="col-span-2"><Detail label="Instructions" value={transfer.instructions} /></div>}
            </dl>
        </div>
    );
}

export default function BookingDetailsPanel({ booking }: { booking: BookingVoucher }) {
    const nights = bookingNights(booking);
    const roomTypes = bookingRoomTypes(booking);

    const itinerary = booking.itinerary_details;
    const outbound = booking.mode_of_transport ? isAirTravel(booking.mode_of_transport) : Boolean(booking.airline?.trim());
    const returnFlight = booking.departure_mode_of_transport ? isAirTravel(booking.departure_mode_of_transport) : Boolean(booking.departure_airline?.trim());
    const arrivalTravel = !outbound && [booking.mode_of_transport, dateAndTime(booking.flight_arrival_date, booking.arrival_time)].filter(Boolean).join(' · ');
    const departureTravel = !returnFlight && [booking.departure_mode_of_transport, dateAndTime(booking.flight_departure_date, booking.departure_time)].filter(Boolean).join(' · ');
    const transfers = [itinerary?.arrival_transfer, itinerary?.departure_transfer].some(
        transfer => Object.values(transfer ?? {}).some(value => value?.trim())
    );

    return (
        <>
            <Section title="Accommodation">
                <p className="break-words text-base font-semibold text-gray-950">{booking.property_name}</p>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
                    <Detail label="Check-in" value={formatTripDate(booking.check_in_date)} />
                    <Detail label="Check-out" value={formatTripDate(booking.check_out_date)} />
                    <div className="col-span-2">
                        <Detail label="Stay length" value={nights !== undefined ? `${nights} ${nights === 1 ? 'night' : 'nights'}` : undefined} />
                    </div>
                    {roomTypes.length > 0 && <div className="col-span-2">
                        <Detail label="Room type" value={roomTypes.join('\n')} />
                    </div>}
                    <Detail label="Meal plan" value={booking.meal_plan} />
                </dl>
            </Section>

            <Section title="Guests & Rooms">
                <dl className="grid grid-cols-3 divide-x divide-gray-200">
                    {([
                        ['Adults', booking.number_of_adults],
                        ['Children', booking.number_of_children],
                        ['Rooms', booking.number_of_rooms],
                    ] as const).map(([label, count]) => (
                        <div key={label} className="flex flex-wrap items-baseline justify-center gap-x-1.5 px-1 text-gray-900">
                            <dt className="order-2 text-xs text-gray-600">{label}</dt>
                            <dd className="text-lg font-semibold tabular-nums">{count ?? '—'}</dd>
                        </div>
                    ))}
                </dl>
            </Section>

            {(outbound || returnFlight || booking.flight_details) && (
                <Section title="Flight Details">
                    {outbound && <Flight label="Outbound" airline={booking.airline} leg={itinerary?.outbound}
                        departure={dateAndTime(itinerary?.outbound?.other_date, itinerary?.outbound?.other_time)}
                        arrival={dateAndTime(booking.flight_arrival_date, booking.arrival_time)}
                    />}
                    {returnFlight && <Flight label="Return" airline={booking.departure_airline} leg={itinerary?.return}
                        departure={dateAndTime(booking.flight_departure_date, booking.departure_time)}
                        arrival={dateAndTime(itinerary?.return?.other_date, itinerary?.return?.other_time)}
                    />}
                    {booking.flight_details && <p className="whitespace-pre-line break-words text-sm text-gray-700">{booking.flight_details}</p>}
                </Section>
            )}

            {(transfers || booking.driver_contact) && (
                <Section title="Transfers">
                    <Transfer label="Arrival transfer" transfer={itinerary?.arrival_transfer} />
                    <Transfer label="Departure transfer" transfer={itinerary?.departure_transfer} />
                    {booking.driver_contact && <dl><Detail label="Driver contact" value={booking.driver_contact} /></dl>}
                </Section>
            )}

            {(arrivalTravel || departureTravel || booking.special_transport_note) && (
                <Section title="Travel information">
                    <dl className="space-y-2">
                        <Detail label="Arrival" value={arrivalTravel} />
                        <Detail label="Departure" value={departureTravel} />
                        <Detail label="Transport notes" value={booking.special_transport_note} />
                    </dl>
                </Section>
            )}
        </>
    );
}
