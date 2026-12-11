import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import type { QuotationVoucher } from '../../types';
import { Plus, Calendar, Search, ChevronLeft, ChevronRight } from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { rangeBoundaries, validDashboardDate, type DateRange } from '../../lib/dashboardMetrics';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from '../../components/ui/Table';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/Card';
import { useAuth } from '../../context/AuthContext';
import { Switch } from '../../components/ui/Switch';
import { Label } from '../../components/ui/Label';

export default function QuotationList() {
    const [params] = useSearchParams();
    const pending = params.get('status') === 'Tentative';
    const from = params.get('from');
    const to = params.get('to');
    const range = pending && validDashboardDate(from) && validDashboardDate(to) && from <= to ? { start: from, end: to } : undefined;
    return <Quotations key={JSON.stringify([pending, range])} pending={pending} range={range} />;
}

function Quotations({ pending, range }: { pending: boolean; range?: DateRange }) {
    const navigate = useNavigate();
    const [quotations, setQuotations] = useState<QuotationVoucher[]>([]);
    const [loading, setLoading] = useState(true);
    const [searchTerm, setSearchTerm] = useState('');
    const [currentPage, setCurrentPage] = useState(1);
    const [showOnlyMine, setShowOnlyMine] = useState(false);
    const itemsPerPage = 15;
    const { user } = useAuth();

    const bounds = range ? rangeBoundaries(range) : undefined;
    const startDate = bounds?.start;
    const endDate = bounds?.end;

    useEffect(() => {
        let active = true;

        async function fetchQuotations() {
            try {
                const rows: QuotationVoucher[] = [];
                const pageSize = 1000;
                for (let offset = 0; active; offset += pageSize) {
                    let query = supabase.from('quotation_vouchers').select('*, profiles(full_name)');
                    if (pending) query = query.eq('booking_status', 'Tentative');
                    if (startDate && endDate) query = query.gte('created_at', startDate).lt('created_at', endDate);
                    const { data, error } = await query.order('created_at', { ascending: false })
                        .order('id').range(offset, offset + pageSize - 1);
                    if (error) throw error;
                    rows.push(...(data ?? []));
                    if (!data || data.length < pageSize) break;
                }
                if (active) setQuotations(rows);
            } catch (error) {
                if (active) console.error('Error fetching quotations:', error);
            } finally {
                if (active) setLoading(false);
            }
        }

        void fetchQuotations();
        return () => { active = false; };
    }, [pending, startDate, endDate]);

    const filteredQuotations = quotations.filter(quote => {
        const matchesSearch = 
            quote.client_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
            quote.reference_number.toLowerCase().includes(searchTerm.toLowerCase());
            
        const matchesMine = !showOnlyMine || quote.consultant_id === user?.id;
        
        return matchesSearch && matchesMine;
    });

    const totalPages = Math.ceil(filteredQuotations.length / itemsPerPage);
    const currentQuotations = filteredQuotations.slice(
        (currentPage - 1) * itemsPerPage,
        currentPage * itemsPerPage
    );

    if (loading) return (
        <div className="flex items-center justify-center p-8">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
        </div>
    );

    return (
        <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                    <h1 className="text-3xl font-bold tracking-tight text-foreground">{pending ? 'Pending quotations' : 'Quotations'}</h1>
                    {pending ? (
                        <div className="mt-1 flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
                            {range && <span>{format(parseISO(range.start), 'd MMM yyyy')} – {format(parseISO(range.end), 'd MMM yyyy')}</span>}
                            <Link to="/quotations" className="font-medium text-brand-800 hover:underline">View all quotations</Link>
                        </div>
                    ) : <p className="text-muted-foreground mt-1">Manage all client travel quotations.</p>}
                </div>
                <Link to="/quotations/new">
                    <Button>
                        <Plus className="h-4 w-4 mr-2" />
                        Create Quotation
                    </Button>
                </Link>
            </div>

            <Card>
                <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 space-y-0 pb-7">
                    <CardTitle>Quotations</CardTitle>
                    <div className="flex flex-col sm:flex-row items-center gap-4 w-full sm:w-auto">
                        <div className="flex items-center space-x-2 bg-gray-50 px-3 py-2 rounded-lg border border-gray-100">
                            <Switch 
                                id="show-mine-quotes" 
                                checked={showOnlyMine}
                                onCheckedChange={checked => { setShowOnlyMine(checked); setCurrentPage(1); }}
                            />
                            <Label htmlFor="show-mine-quotes" className="text-sm font-medium cursor-pointer">My Quotations</Label>
                        </div>
                        <div className="w-full sm:w-64">
                            <div className="relative">
                                <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                                <Input
                                    placeholder="Search quotations..."
                                    className="pl-9"
                                    value={searchTerm}
                                    onChange={event => { setSearchTerm(event.target.value); setCurrentPage(1); }}
                                />
                            </div>
                        </div>
                    </div>
                </CardHeader>
                <CardContent>
                    <div className="rounded-md border overflow-x-auto">
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Reference</TableHead>
                                    <TableHead>Client</TableHead>
                                    <TableHead>Package Info</TableHead>
                                    <TableHead>Status</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {loading ? (
                                    <TableRow>
                                        <TableCell colSpan={5} className="text-center py-8 text-muted-foreground">
                                            Loading quotations...
                                        </TableCell>
                                    </TableRow>
                                ) : filteredQuotations.length === 0 ? (
                                    <TableRow>
                                        <TableCell colSpan={5} className="text-center py-8 text-muted-foreground">
                                            No quotations found. Create your first one!
                                        </TableCell>
                                    </TableRow>
                                ) : (
                                    currentQuotations.map((quote) => (
                                        <TableRow
                                            key={quote.id}
                                            className="group cursor-pointer hover:bg-muted/50 transition-colors"
                                            onClick={() => navigate(`/quotations/${quote.id}`)}
                                        >
                                            <TableCell className="font-medium">
                                                <div className="flex flex-col">
                                                    <span className="font-mono text-sm">{quote.reference_number || 'DRAFT'}</span>
                                                    <span className="text-xs text-muted-foreground">
                                                        Created by {Array.isArray(quote.profiles) ? quote.profiles[0]?.full_name : quote.profiles?.full_name || 'Unknown'}
                                                    </span>
                                                </div>
                                            </TableCell>
                                            <TableCell>
                                                <div className="font-medium">{quote.client_name}</div>
                                                <div className="text-xs text-muted-foreground">
                                                    {quote.number_of_adults || 0}A, {quote.number_of_children || 0}C | {quote.number_of_rooms || 1} Room{quote.number_of_rooms !== 1 ? 's' : ''}
                                                </div>
                                            </TableCell>
                                            <TableCell>
                                                <div className="text-sm">{quote.package_type || 'Custom Package'}</div>
                                                <div className="text-xs text-muted-foreground flex items-center mt-0.5">
                                                    <Calendar className="h-3 w-3 mr-1" />
                                                    {quote.check_in_date ? format(new Date(quote.check_in_date), 'MMM d, yyyy') : 'Date TBD'}
                                                </div>
                                            </TableCell>
                                            <TableCell>
                                                <span className={`inline-flex items-center px-2 py-1 rounded-full text-xs font-medium ring-1 ring-inset ${quote.booking_status === 'Confirmed'
                                                    ? 'bg-green-50 text-green-700 ring-green-600/20'
                                                    : 'bg-yellow-50 text-yellow-800 ring-yellow-600/20'
                                                    }`}>
                                                    {quote.booking_status}
                                                </span>
                                            </TableCell>
                                        </TableRow>
                                    ))
                                )}
                            </TableBody>
                        </Table>
                    </div>
                    {totalPages > 1 && (
                        <div className="flex items-center justify-between px-2 py-4">
                            <div className="text-sm text-muted-foreground">
                                Showing {((currentPage - 1) * itemsPerPage) + 1} to {Math.min(currentPage * itemsPerPage, filteredQuotations.length)} of {filteredQuotations.length} entries
                            </div>
                            <div className="flex items-center space-x-2">
                                <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                                    disabled={currentPage === 1}
                                >
                                    <ChevronLeft className="h-4 w-4" />
                                </Button>
                                <div className="text-sm font-medium">
                                    Page {currentPage} of {totalPages}
                                </div>
                                <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                                    disabled={currentPage === totalPages}
                                >
                                    <ChevronRight className="h-4 w-4" />
                                </Button>
                            </div>
                        </div>
                    )}
                </CardContent>
            </Card>
        </div>
    );
}
