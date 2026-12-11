import { useId, useState, type ReactNode } from 'react';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ArrowDown, ArrowDownRight, ArrowUp, ArrowUpRight, ClipboardList, FileClock, Users, Wallet, type LucideIcon } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useDashboardStats } from '../hooks/useDashboardStats';
import { countFormat, dashboardRanges, kes, percentage, rangeLabel, type DateRange, type summarizeDashboard } from '../lib/dashboardMetrics';
import { cn } from '../lib/utils';
import { DashboardDateFilter, type DateSelection } from '../components/dashboard/DashboardDateFilter';

const card = 'min-w-0 rounded-[10px] border border-gray-200 bg-white';
const linkStyle = 'shrink-0 text-xs font-medium text-brand-800 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-700';
const inputStyle = 'h-9 min-w-0 rounded-md border border-gray-200 bg-white px-2.5 text-sm font-medium text-gray-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-700';
const compactMoney = new Intl.NumberFormat('en-KE', { notation: 'compact', maximumFractionDigits: 1 });
const growthFormat = new Intl.NumberFormat('en-KE', { style: 'percent', maximumFractionDigits: 1, signDisplay: 'exceptZero' });

function Section({ title, action, children, className }: { title: string; action?: ReactNode; children: ReactNode; className?: string }) {
    const id = useId();
    return (
        <section aria-labelledby={id} className={cn(card, 'p-4', className)}>
            <div className="mb-3 flex min-h-7 flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
                <h2 id={id} className="text-[15px] font-semibold leading-5 text-gray-950">{title}</h2>
                {action}
            </div>
            {children}
        </section>
    );
}

function Empty({ children }: { children: ReactNode }) {
    return <p className="grid min-h-24 place-items-center px-2 py-4 text-center text-sm text-gray-600">{children}</p>;
}

function Skeleton({ className }: { className?: string }) {
    return <span aria-hidden="true" className={cn('block animate-pulse rounded bg-gray-100 motion-reduce:animate-none', className)} />;
}

function Metric({ label, icon: Icon, value, comparison, action, loading, attention }: {
    label: string;
    icon: LucideIcon;
    value?: string;
    comparison?: ReactNode;
    action?: ReactNode;
    loading: boolean;
    attention?: boolean;
}) {
    return (
        <div className={cn(card, 'flex min-h-28 flex-col p-3.5 sm:p-4')}>
            <div className="flex items-start justify-between gap-2">
                <h2 className="text-xs font-medium text-gray-600">{label}</h2>
                <Icon aria-hidden="true" className={cn('h-[17px] w-[17px] shrink-0', attention ? 'text-amber-700' : 'text-gray-500')} />
            </div>
            {loading ? <Skeleton className="mt-2 h-7 w-3/4" /> : (
                <p className={cn('mt-1.5 break-words text-2xl font-semibold leading-7 tracking-tight tabular-nums', attention ? 'text-amber-800' : 'text-gray-950')}>{value ?? '—'}</p>
            )}
            <div className="mt-auto flex flex-wrap items-center gap-x-2 gap-y-1 pt-2 text-xs text-gray-600">
                {loading ? <Skeleton className="h-3 w-24" /> : <>{comparison}{action}</>}
            </div>
        </div>
    );
}

function Growth({ value, previous, baseline, range }: { value: number; previous: number; baseline: boolean; range: DateRange }) {
    if (!baseline || previous <= 0) return <span>{baseline ? 'No positive baseline' : 'No prior-period data'}</span>;
    const change = (value - previous) / previous;
    const Icon = change > 0 ? ArrowUpRight : ArrowDownRight;
    return (
        <>
            <span className={cn('inline-flex items-center gap-0.5 font-medium tabular-nums',
                change > 0 ? 'text-emerald-700' : change < 0 ? 'text-rose-700' : 'text-gray-600')}>
                {change !== 0 && <Icon aria-hidden="true" className="h-3.5 w-3.5" />}
                {growthFormat.format(change)}
            </span>
            <span title={rangeLabel(range)}>vs prior period</span>
        </>
    );
}

function Bar({ ratio, accent = false }: { ratio: number; accent?: boolean }) {
    return <span aria-hidden="true" className="block h-1.5 overflow-hidden rounded-full bg-gray-100">
        <span className={cn('block h-full rounded-full', accent ? 'bg-brand-500' : 'bg-gray-400')}
            style={{ width: `${Math.max(0, Math.min(ratio * 100, 100))}%` }} />
    </span>;
}

type DashboardSummary = ReturnType<typeof summarizeDashboard>;
type ChartMetric = 'count' | 'revenue';

function Performance({ data, loading, metric, onMetric }: {
    data?: DashboardSummary;
    loading: boolean;
    metric: ChartMetric;
    onMetric: (metric: ChartMetric) => void;
}) {
    const gradient = useId();
    const revenue = metric === 'revenue';
    const points = data?.chart ?? [];
    return (
        <Section title="Booking performance" className="xl:col-span-2" action={
            <div role="group" aria-label="Performance metric" className="flex rounded-md border border-gray-200 p-0.5">
                {(['count', 'revenue'] as const).map(option => (
                    <button key={option} type="button" aria-pressed={metric === option} onClick={() => onMetric(option)}
                        className={cn('rounded px-2.5 py-1 text-xs font-medium text-gray-600 hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-700',
                            metric === option && 'bg-gray-100 text-gray-950')}>
                        {option === 'count' ? 'Bookings' : 'Revenue'}
                    </button>
                ))}
            </div>
        }>
            <div className="h-[244px] min-w-0">
                {loading ? <Skeleton className="h-full w-full" /> : !data?.totals.count || (revenue && !data.totals.hasRevenue) ? (
                    <Empty>{revenue ? 'No recorded revenue in this period.' : 'No bookings in this period.'}</Empty>
                ) : (
                    <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                        <AreaChart data={points} margin={{ top: 8, right: 10, bottom: 2, left: 0 }} accessibilityLayer>
                            <defs>
                                <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
                                    <stop offset="0%" stopColor="#ffc730" stopOpacity={0.25} />
                                    <stop offset="100%" stopColor="#ffc730" stopOpacity={0.02} />
                                </linearGradient>
                            </defs>
                            <CartesianGrid vertical={false} stroke="#e5e7eb" strokeDasharray="3 3" />
                            <XAxis dataKey="key" tickFormatter={key => points.find(point => point.key === key)?.axisLabel ?? key}
                                tick={{ fill: '#4b5563', fontSize: 11 }} tickMargin={8} minTickGap={22} axisLine={false} tickLine={false} />
                            <YAxis width={revenue ? 75 : 38} allowDecimals={revenue} tick={{ fill: '#4b5563', fontSize: 11 }}
                                tickFormatter={value => revenue ? `KES ${compactMoney.format(value)}` : countFormat.format(value)}
                                axisLine={false} tickLine={false} />
                            <Tooltip cursor={{ stroke: '#d1d5db', strokeDasharray: '3 3' }} content={({ active, payload }) => {
                                const point = payload?.[0]?.payload as DashboardSummary['chart'][number] | undefined;
                                if (!active || !point) return null;
                                return <div className="rounded-md border border-gray-200 bg-white px-3 py-2 text-xs text-gray-700">
                                    <p className="font-medium text-gray-950">{point.label}</p>
                                    <p className="mt-1">{revenue ? kes.format(point.revenue) : `${countFormat.format(point.count)} bookings`}</p>
                                </div>;
                            }} />
                            <Area type="linear" dataKey={metric} name={revenue ? 'Revenue' : 'Bookings'} stroke="#b38b21" strokeWidth={2}
                                fill={`url(#${gradient})`} dot={points.length === 1 ? { r: 3, fill: '#b38b21' } : false}
                                activeDot={{ r: 4, fill: '#b38b21', stroke: '#fff', strokeWidth: 2 }} isAnimationActive={false} />
                        </AreaChart>
                    </ResponsiveContainer>
                )}
            </div>
        </Section>
    );
}

function LeadSources({ data, loading }: { data?: DashboardSummary; loading: boolean }) {
    return (
        <Section title="Lead sources" action={data && <span className="text-xs font-medium tabular-nums text-gray-600">{countFormat.format(data.leadTotal)} total</span>}>
            {loading ? <Skeleton className="h-56 w-full" /> : !data?.leadSources.length ? <Empty>No booking-linked leads in this period.</Empty> : (
                <ul className="max-h-[244px] space-y-3 overflow-y-auto pr-1 [scrollbar-width:thin]">
                    {data.leadSources.map(source => {
                        const ratio = source.count / data.leadTotal;
                        return <li key={source.name}>
                            <div className="mb-1.5 flex items-start justify-between gap-2 text-xs">
                                <span className="break-words font-medium text-gray-800">{source.name}</span>
                                <span className="shrink-0 tabular-nums text-gray-600">{countFormat.format(source.count)} · {percentage.format(ratio)}</span>
                            </div>
                            <Bar ratio={ratio} />
                        </li>;
                    })}
                </ul>
            )}
        </Section>
    );
}

function Consultants({ data, loading }: { data?: DashboardSummary; loading: boolean }) {
    const [sort, setSort] = useState<{ key: 'count' | 'revenue'; order: 'ascending' | 'descending' }>({ key: 'revenue', order: 'descending' });
    const consultants = [...(data?.consultants ?? [])].sort((a, b) =>
        (sort.order === 'ascending' ? a[sort.key] - b[sort.key] : b[sort.key] - a[sort.key]) || a.name.localeCompare(b.name));
    const leader = data?.consultants[0];
    return (
        <Section title="Consultant sales performance" className="xl:col-span-2" action={
            data && <span className="text-xs text-gray-600">{countFormat.format(data.totalConsultants)} {data.totalConsultants === 1 ? 'consultant' : 'consultants'}</span>
        }>
            {loading ? <Skeleton className="h-44 w-full" /> : !consultants.length ? <Empty>No consultant bookings in this period.</Empty> : (
                <div className="overflow-x-auto">
                    <table className="w-full min-w-[500px] border-collapse text-sm">
                        <thead className="border-y border-gray-200 text-xs text-gray-600">
                            <tr>
                                <th scope="col" className="py-2 pl-2 text-left font-medium">Rank</th>
                                <th scope="col" className="px-2 py-2 text-left font-medium">Consultant</th>
                                {(['count', 'revenue'] as const).map(key => (
                                    <th key={key} scope="col" aria-sort={sort.key === key ? sort.order : 'none'} className="px-2 py-2 text-right font-medium">
                                        <button type="button" onClick={() => setSort(previous => ({
                                            key, order: previous.key === key && previous.order === 'descending' ? 'ascending' : 'descending',
                                        }))} className="inline-flex items-center gap-1 whitespace-nowrap rounded-sm hover:text-gray-950 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-700">
                                            {key === 'count' ? 'Bookings' : 'Revenue'}
                                            {sort.key === key && (sort.order === 'ascending' ? <ArrowUp aria-hidden="true" className="h-3 w-3" /> : <ArrowDown aria-hidden="true" className="h-3 w-3" />)}
                                        </button>
                                    </th>
                                ))}
                                <th scope="col" className="px-2 py-2 text-right font-medium">Contribution</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                            {consultants.map((person, index) => {
                                const first = person.id === leader?.id && leader.revenue > 0;
                                const ratio = data && data.totals.revenue > 0 ? person.revenue / data.totals.revenue : undefined;
                                return <tr key={person.id} className={first ? 'bg-brand-50/55' : 'hover:bg-gray-50'}>
                                    <td className="py-2.5 pl-2 tabular-nums text-gray-600">{index + 1}</td>
                                    <th scope="row" className="px-2 py-2.5 text-left font-medium text-gray-900">{person.name}</th>
                                    <td className="px-2 py-2.5 text-right tabular-nums text-gray-700">{countFormat.format(person.count)}</td>
                                    <td className="whitespace-nowrap px-2 py-2.5 text-right font-medium tabular-nums text-gray-900">{kes.format(person.revenue)}</td>
                                    <td className="px-2 py-2.5 text-right text-xs tabular-nums text-gray-700">
                                        <span>{ratio === undefined ? '—' : percentage.format(ratio)}</span>
                                        {ratio !== undefined && <span className="ml-auto mt-1 block w-16"><Bar ratio={ratio} accent={first} /></span>}
                                    </td>
                                </tr>;
                            })}
                        </tbody>
                    </table>
                </div>
            )}
        </Section>
    );
}

function Rankings({ data, loading, range }: { data?: DashboardSummary; loading: boolean; range: DateRange }) {
    return (
        <div className="grid min-w-0 content-start gap-3 sm:grid-cols-2 xl:grid-cols-1">
            <Section title="Top properties" action={<Link to={`/properties/top?from=${range.start}&to=${range.end}`} className={linkStyle}>View all</Link>}>
                {loading ? <Skeleton className="h-28 w-full" /> : !data?.properties.length ? <Empty>No property bookings in this period.</Empty> : (
                    <ol className="space-y-2.5">
                        {data.properties.map(property => <li key={property.name}>
                            <div className="mb-1 flex justify-between gap-3 text-xs">
                                <span className="break-words font-medium text-gray-800">{property.name}</span>
                                <span className="tabular-nums text-gray-700" aria-label={`${property.count} bookings`}>{countFormat.format(property.count)}</span>
                            </div>
                            <Bar ratio={property.count / data.properties[0].count} />
                        </li>)}
                    </ol>
                )}
            </Section>
            <Section title="Top clients" action={<Link to={`/reports/clients?from=${range.start}&to=${range.end}`} className={linkStyle}>View all</Link>}>
                {loading ? <Skeleton className="h-28 w-full" /> : !data?.clients.length ? <Empty>No client bookings in this period.</Empty> : (
                    <ol className="divide-y divide-gray-100">
                        {data.clients.map(client => {
                            const initials = client.name.split(/\s+/).filter((_, index, words) => index === 0 || index === words.length - 1)
                                .map(word => Array.from(word)[0]).join('').toLocaleUpperCase();
                            return <li key={client.name} className="flex flex-wrap items-center gap-2 py-2 first:pt-0 last:pb-0">
                                <span aria-hidden="true" className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-gray-100 text-[10px] font-semibold text-gray-700">{initials}</span>
                                <span className="min-w-[5rem] flex-1">
                                    <span className="block break-words text-xs font-medium text-gray-900">{client.name}</span>
                                    <span className="block text-xs text-gray-600">{countFormat.format(client.count)} {client.count === 1 ? 'booking' : 'bookings'}</span>
                                </span>
                                {client.hasRevenue && <span className="ml-auto text-xs font-medium tabular-nums text-gray-800">{kes.format(client.revenue)}</span>}
                            </li>;
                        })}
                    </ol>
                )}
            </Section>
        </div>
    );
}

export default function Dashboard() {
    const { profile, user } = useAuth();
    const metadataName: unknown = user?.user_metadata.full_name;
    const name = profile?.full_name?.trim() || (typeof metadataName === 'string' ? metadataName.trim() : '');
    const [selection, setSelection] = useState<DateSelection>({ period: 'year' });
    const [metric, setMetric] = useState<ChartMetric>('count');
    const { current, previous } = dashboardRanges(selection.period === 'all' ? 'year' : selection.period, new Date(), selection.custom);
    const { stats, loading, error, retry } = useDashboardStats(current, previous);
    return (
        <div className="space-y-3 text-gray-900">
            <header className="flex flex-wrap items-start justify-between gap-2 pb-1">
                <h1 className="text-[27px] font-semibold leading-tight tracking-tight">{name ? `Hello, ${name.split(/\s+/)[0]}` : 'Hello'}</h1>
                <DashboardDateFilter selection={selection} current={current} onChange={setSelection} />
            </header>

            {error ? <div role="alert" className={cn(card, 'flex flex-wrap items-center justify-between gap-2 p-4 text-sm')}>
                <p>Dashboard data could not be loaded.</p>
                <button type="button" className={cn(inputStyle, 'hover:bg-gray-50')} onClick={retry}>Retry</button>
            </div> : (
                <div aria-busy={loading} className="space-y-3">
                    {loading && <p role="status" className="sr-only">Loading dashboard data</p>}
                    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                        <Metric label="Total Revenue" icon={Wallet} loading={loading} value={stats && kes.format(stats.totals.revenue)}
                            comparison={stats && <Growth value={stats.totals.revenue} previous={stats.comparison.revenue} baseline={stats.comparison.hasRevenue} range={previous} />} />
                        <Metric label="Total Bookings" icon={ClipboardList} loading={loading} value={stats && countFormat.format(stats.totals.count)}
                            comparison={stats && <Growth value={stats.totals.count} previous={stats.comparison.count} baseline={stats.comparison.count > 0} range={previous} />} />
                        <Metric label="Pending Quotes" icon={FileClock} loading={loading} value={stats && countFormat.format(stats.pendingQuotes)}
                            attention={!!stats?.pendingQuotes}
                            action={<Link className={linkStyle} to={`/quotations?status=Tentative&from=${current.start}&to=${current.end}`}>View quotes <ArrowUpRight aria-hidden="true" className="inline h-3 w-3" /></Link>} />
                        <Metric label="Total Leads" icon={Users} loading={loading} value={stats && countFormat.format(stats.leadTotal)}
                            comparison={stats && <span>Booking-linked leads</span>} />
                    </div>
                    <div className="grid items-stretch gap-3 xl:grid-cols-3">
                        <Performance data={stats} loading={loading} metric={metric} onMetric={setMetric} />
                        <LeadSources data={stats} loading={loading} />
                    </div>
                    <div className="grid items-start gap-3 xl:grid-cols-3">
                        <Consultants data={stats} loading={loading} />
                        <Rankings data={stats} loading={loading} range={current} />
                    </div>
                </div>
            )}
        </div>
    );
}
