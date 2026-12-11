import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useEffect, useId, useMemo, useRef, useState, type MouseEvent } from 'react';
import { useAuth } from '../../context/AuthContext';
import { supabase } from '../../lib/supabase';
import { OfflineNotice } from '../ui/OfflineNotice';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { pageVariants } from '../../lib/motion';
import {
    LayoutDashboard, FileText, Settings, LogOut, Hotel, Users, FileBadge, Menu, X,
    PanelLeftClose, ChevronRight, ChevronDown, Utensils, BedDouble, LayoutGrid,
    Calendar as CalendarIcon, Shield, Check, Ban, FileCheck, BarChart3, TrainFront,
    type LucideIcon,
} from 'lucide-react';
import { cn } from '../../lib/utils';

interface Destination {
    name: string;
    href: string;
    icon: LucideIcon;
}

interface NavigationGroup {
    name: string;
    icon: LucideIcon;
    children: Destination[];
}

const preferenceKey = 'hhtravel.sidebar.collapsed';
const focus = 'focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-700';
const row = `flex h-[42px] w-full items-center gap-2.5 rounded-md px-2.5 text-left text-sm whitespace-nowrap font-medium transition-colors ${focus}`;
const activeRow = 'bg-brand-50 text-brand-800';
const inactiveRow = 'text-gray-600 hover:bg-gray-100 hover:text-gray-950';
const iconButton = `grid h-8 w-8 shrink-0 place-items-center rounded-md text-gray-600 hover:bg-gray-100 hover:text-gray-950 ${focus}`;
const popoverStyle = 'fixed inset-auto m-0 overflow-y-auto overscroll-contain rounded-lg border border-gray-200 bg-white p-1.5 shadow-subtle';

function isDestination(path: string, href: string) {
    return path === href || (href !== '/' && path.startsWith(href + '/'));
}

function NavigationLink({ item, collapsed, nested = false, onFollow }: {
    item: Destination;
    collapsed?: boolean;
    nested?: boolean;
    onFollow?: () => void;
}) {
    return (
        <NavLink to={item.href} end={item.href === '/' || item.href === '/settings'} aria-label={collapsed ? item.name : undefined}
            title={collapsed ? item.name : undefined} onClick={onFollow}
            className={({ isActive }) => cn(row, isActive ? activeRow : inactiveRow,
                collapsed && 'justify-center px-0', nested && 'h-9 px-2')}>
            <item.icon aria-hidden="true" className={cn('h-[19px] w-[19px] shrink-0', nested && 'h-4 w-4')} />
            {!collapsed && <span>{item.name}</span>}
        </NavLink>
    );
}

function NavigationSection({ item, expanded, collapsed, containsCurrent, onToggle, onFollow }: {
    item: NavigationGroup;
    expanded: boolean;
    collapsed: boolean;
    containsCurrent: boolean;
    onToggle: () => void;
    onFollow?: () => void;
}) {
    const id = useId();
    const panel = useRef<HTMLDivElement>(null);
    const reducedMotion = useReducedMotion();

    function placeMenu(event: MouseEvent<HTMLButtonElement>) {
        if (!panel.current) return;
        const bounds = event.currentTarget.getBoundingClientRect();
        const height = Math.min(item.children.length * 36 + 40, window.innerHeight - 16);
        panel.current.style.top = `${Math.max(8, Math.min(bounds.top, window.innerHeight - height - 8))}px`;
        panel.current.style.left = `${bounds.right + 12}px`;
        panel.current.style.maxHeight = `${height}px`;
    }

    return (
        <div>
            <button type="button" className={cn(row, inactiveRow, collapsed && 'relative justify-center px-0')}
                title={collapsed ? item.name : undefined} aria-label={collapsed ? item.name : undefined}
                popoverTarget={collapsed ? id : undefined} aria-controls={collapsed ? undefined : id}
                aria-expanded={collapsed ? undefined : expanded} onClick={collapsed ? placeMenu : onToggle}>
                <item.icon aria-hidden="true" className="h-[19px] w-[19px] shrink-0" />
                {collapsed ? (
                    containsCurrent && <span aria-label="Contains current page" className="absolute right-0.5 top-1/2 h-1.5 w-1.5 -translate-y-1/2 rounded-full bg-brand-700" />
                ) : (
                    <>
                        <span className="flex-1">{item.name}</span>
                        <ChevronDown aria-hidden="true" className={cn('h-3.5 w-3.5 text-gray-500 transition-transform duration-200 motion-reduce:transition-none', expanded && 'rotate-180')} />
                    </>
                )}
            </button>
            {collapsed ? (
                <div ref={panel} id={id} popover="auto" role="group" aria-label={item.name} className={cn(popoverStyle, 'w-48')}>
                    <p className="px-2 py-1.5 text-xs font-semibold text-gray-700">{item.name}</p>
                    {item.children.map(child => <NavigationLink key={child.href} item={child} nested onFollow={() => panel.current?.hidePopover()} />)}
                </div>
            ) : (
                <motion.div id={id} initial={false} animate={{ height: expanded ? 'auto' : 0, opacity: expanded ? 1 : 0 }}
                    transition={{ duration: reducedMotion ? 0 : 0.22 }} className="overflow-hidden" inert={!expanded}>
                    <div className="mb-1 ml-5 space-y-0.5 border-l border-gray-200 pl-2.5">
                        {item.children.map(child => <NavigationLink key={child.href} item={child} nested onFollow={onFollow} />)}
                    </div>
                </motion.div>
            )}
        </div>
    );
}

type Account = { name: string; initials: string; role: string; admin: boolean };

function AccountFooter({ account, collapsed, path, onSignOut, onFollow }: {
    account: Account;
    collapsed: boolean;
    path: string;
    onSignOut: () => Promise<void>;
    onFollow?: () => void;
}) {
    const id = useId();
    const menu = useRef<HTMLDivElement>(null);

    useEffect(() => { menu.current?.hidePopover(); }, [path]);

    function placeMenu(event: MouseEvent<HTMLButtonElement>) {
        if (!menu.current) return;
        const bounds = event.currentTarget.getBoundingClientRect();
        const width = Math.max(160, bounds.width);
        menu.current.style.width = `${width}px`;
        menu.current.style.left = `${Math.max(8, Math.min(bounds.left, window.innerWidth - width - 8))}px`;
        menu.current.style.bottom = `${window.innerHeight - bounds.top + 5}px`;
    }

    return (
        <footer className="shrink-0 border-t border-gray-200 p-2">
            <button type="button" popoverTarget={id} onClick={placeMenu} aria-label={`Account menu for ${account.name}`}
                title={collapsed ? account.name : undefined}
                className={cn(row, inactiveRow, 'h-12 gap-2', collapsed && 'justify-center px-0')}>
                <span aria-hidden="true" className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-brand-100 text-xs font-semibold text-brand-900">{account.initials}</span>
                {!collapsed && (
                    <>
                        <span className="min-w-0 flex-1">
                            <span className="block truncate leading-4 text-gray-900">{account.name}</span>
                            <span className="mt-0.5 block text-xs font-normal leading-4 text-gray-600">{account.role}</span>
                        </span>
                        <ChevronDown aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-gray-500" />
                    </>
                )}
            </button>
            <div ref={menu} id={id} popover="auto" role="group" aria-label="Account" className={popoverStyle}>
                {account.admin && <NavigationLink item={{ name: 'Settings', href: '/settings', icon: Settings }} nested
                    onFollow={() => { menu.current?.hidePopover(); onFollow?.(); }} />}
                <button type="button" className={cn(row, 'h-9 px-2 text-gray-700 hover:bg-rose-50 hover:text-rose-800')}
                    onClick={() => { menu.current?.hidePopover(); void onSignOut(); }}>
                    <LogOut aria-hidden="true" className="h-4 w-4 shrink-0" /> Sign Out
                </button>
            </div>
        </footer>
    );
}

function Sidebar({ navigation, account, path, collapsed = false, onCollapse, onDismiss, onSignOut }: {
    navigation: (Destination | NavigationGroup)[];
    account: Account;
    path: string;
    collapsed?: boolean;
    onCollapse?: () => void;
    onDismiss?: () => void;
    onSignOut: () => Promise<void>;
}) {
    const [expanded, setExpanded] = useState<Record<string, boolean>>({});
    const activeGroup = navigation.find(item => 'children' in item && item.children.some(child => isDestination(path, child.href)))?.name;

    const [previousPath, setPreviousPath] = useState(path);
    if (previousPath !== path) {
        setPreviousPath(path);
        if (activeGroup) setExpanded(previous => ({ ...previous, [activeGroup]: true }));
    }

    return (
        <div className="flex h-full min-h-0 flex-col border-r border-gray-200 bg-white">
            <header className={cn('flex h-16 shrink-0 items-center justify-between gap-2 px-4', collapsed && 'justify-center px-1')}>
                {collapsed ? (
                    <button type="button" onClick={onCollapse} aria-label="Expand sidebar" title="Expand sidebar"
                        className={cn('flex h-9 items-center gap-0.5 rounded-md px-1 text-gray-950 hover:bg-gray-100', focus)}>
                        <span className="text-base font-black tracking-tighter">H&H</span><ChevronRight aria-hidden="true" className="h-3.5 w-3.5 text-gray-500" />
                    </button>
                ) : (
                    <>
                        <span className="text-2xl font-black tracking-tighter text-gray-950">H&H</span>
                        <button type="button" onClick={onDismiss ?? onCollapse} title={onDismiss ? 'Close navigation' : 'Collapse sidebar'}
                            aria-label={onDismiss ? 'Close navigation' : 'Collapse sidebar'} className={iconButton}>
                            {onDismiss ? <X aria-hidden="true" className="h-[19px] w-[19px]" /> : <PanelLeftClose aria-hidden="true" className="h-[19px] w-[19px]" />}
                        </button>
                    </>
                )}
            </header>
            <nav aria-label="Platform" className="min-h-0 flex-1 space-y-0.5 overflow-y-auto overscroll-contain px-2 pb-2 [scrollbar-color:#d1d5db_transparent] [scrollbar-width:thin]">
                {!collapsed && <p className="px-2.5 pb-1.5 pt-1 text-[10px] font-medium uppercase tracking-widest text-gray-500">Platform</p>}
                {navigation.map(item => 'children' in item ? (
                    <NavigationSection key={item.name} item={item} collapsed={collapsed} containsCurrent={activeGroup === item.name}
                        expanded={expanded[item.name] ?? (activeGroup === item.name)} onFollow={onDismiss}
                        onToggle={() => setExpanded(previous => ({ ...previous, [item.name]: !(previous[item.name] ?? (activeGroup === item.name)) }))} />
                ) : <NavigationLink key={item.href} item={item} collapsed={collapsed} onFollow={onDismiss} />)}
            </nav>
            <AccountFooter account={account} collapsed={collapsed} path={path} onSignOut={onSignOut} onFollow={onDismiss} />
        </div>
    );
}

export default function AppLayout() {
    const { signOut, user, role, profile, loading } = useAuth();
    const navigate = useNavigate();
    const location = useLocation();
    const drawer = useRef<HTMLDialogElement>(null);
    const drawerId = useId();
    const [collapsed, setCollapsed] = useState(() => {
        try { return localStorage.getItem(preferenceKey) === 'true'; }
        catch { return false; }
    });

    useEffect(() => {
        try { localStorage.setItem(preferenceKey, String(collapsed)); }
        catch { /* Keep the current layout when browser storage is unavailable. */ }
    }, [collapsed]);

    useEffect(() => { drawer.current?.close(); }, [location.pathname]);

    useEffect(() => {
        const desktop = window.matchMedia('(min-width: 768px)');
        const closeOnDesktop = () => { if (desktop.matches) drawer.current?.close(); };
        desktop.addEventListener('change', closeOnDesktop);
        return () => desktop.removeEventListener('change', closeOnDesktop);
    }, []);

    const navigation = useMemo<(Destination | NavigationGroup)[]>(() => [
        {
            name: 'Vouchers',
            icon: FileText,
            children: [
                { name: 'Booking Voucher', href: '/bookings', icon: FileText },
                { name: 'Quotation Voucher', href: '/quotations', icon: FileBadge },
                { name: 'Confirmation Voucher', href: '/confirmations', icon: FileCheck },
                { name: 'Train Ticket', href: '/trains', icon: TrainFront },
            ]
        },
        { name: 'Calendar', href: '/calendar', icon: CalendarIcon },
        { name: 'Hotels', href: '/hotels', icon: Hotel },
        ...(role === 'admin' ? [
            { name: 'Dashboard', href: '/', icon: LayoutDashboard },
            {
                name: 'Administration',
                icon: Shield,
                children: [
                    { name: 'Users', href: '/users', icon: Users },
                    { name: 'Reports', href: '/reports', icon: BarChart3 },
                ]
            },
            {
                name: 'Configurations',
                icon: Settings,
                children: [
                    { name: 'Properties', href: '/properties', icon: Hotel },
                    { name: 'Meal Plans', href: '/settings/meal-plans', icon: Utensils },
                    { name: 'Room Types', href: '/settings/room-types', icon: LayoutGrid },
                    { name: 'Bed Types', href: '/settings/bed-types', icon: BedDouble },
                    { name: 'Inclusions', href: '/settings/inclusions', icon: Check },
                    { name: 'Exclusions', href: '/settings/exclusions', icon: Ban },
                ]
            }
        ] : []),
    ], [role]);

    const handleSignOut = async () => {
        await signOut();
        navigate('/login');
    };

    // Access Control: Force logout if profile is deleted
    useEffect(() => {
        const checkProfile = async () => {
            if (user && !loading) {
                const { data, error } = await supabase.from('profiles').select('id').eq('id', user.id).single();
                if (error || !data) {
                    await signOut();
                    navigate('/login');
                }
            }
        };
        checkProfile();
    }, [user, loading, signOut, navigate]);

    const metadataName: unknown = user?.user_metadata.full_name;
    const fullName = profile?.full_name?.trim() || (typeof metadataName === 'string' ? metadataName.trim() : '');
    const initials = fullName
        ? fullName.split(/\s+/).filter((_, index, words) => index === 0 || index === words.length - 1)
            .map(word => Array.from(word)[0]).join('').toLocaleUpperCase()
        : user?.email?.split('@')[0].slice(0, 2).toLocaleUpperCase() || 'H';
    const account = {
        name: fullName || 'Account',
        initials,
        role: role === 'admin' ? 'Administrator' : role === 'consultant' ? 'Consultant' : 'Team member',
        admin: role === 'admin',
    };
    const sidebarProps = { navigation, account, path: location.pathname, onSignOut: handleSignOut };

    return (
        <div className={cn('min-h-screen flex font-sans text-foreground overflow-x-hidden',
            ['/', '/calendar', '/properties/top', '/reports/clients'].includes(location.pathname) ? 'bg-gray-50' : 'bg-mesh')}>
            <aside className={cn('fixed inset-y-0 left-0 z-40 hidden transition-[width] duration-[230ms] ease-in-out motion-reduce:transition-none md:block',
                collapsed ? 'w-[68px]' : 'w-[248px]')}>
                <Sidebar {...sidebarProps} collapsed={collapsed} onCollapse={() => setCollapsed(value => !value)} />
            </aside>

            <header className="fixed inset-x-0 top-0 z-20 flex h-16 items-center justify-between border-b border-gray-200 bg-white px-4 md:hidden">
                <span className="text-lg font-bold tracking-tight">H&H Travel</span>
                <button type="button" className={iconButton} aria-label="Open navigation" aria-controls={drawerId} aria-haspopup="dialog"
                    onClick={() => drawer.current?.showModal()}>
                    <Menu aria-hidden="true" className="h-5 w-5" />
                </button>
            </header>

            <dialog ref={drawer} id={drawerId} aria-label="Dashboard navigation"
                className="fixed inset-y-0 left-0 right-auto m-0 h-[100dvh] max-h-none w-[248px] max-w-[calc(100vw-2rem)] overflow-hidden bg-white p-0 backdrop:bg-black/30 md:hidden"
                onClick={event => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
                <Sidebar {...sidebarProps} onDismiss={() => drawer.current?.close()} />
            </dialog>

            <div className={cn('min-w-0 flex-1 min-h-screen pt-16 transition-[margin-left] duration-[230ms] ease-in-out motion-reduce:transition-none md:pt-0',
                collapsed ? 'md:ml-[68px]' : 'md:ml-[248px]')}>
                <OfflineNotice />
                <main className={cn(
                    'relative overflow-hidden',
                    location.pathname === '/hotels'
                        ? 'h-[calc(100vh-4rem)] md:h-screen w-full p-0'
                        : ['/', '/calendar', '/properties/top', '/reports/clients'].includes(location.pathname)
                            ? 'w-full p-3 sm:p-4 lg:p-5'
                            : 'max-w-7xl mx-auto p-4 sm:p-6 lg:p-8'
                )}>
                    <AnimatePresence mode="wait">
                        <motion.div key={location.pathname} variants={pageVariants} initial="initial" animate="animate" exit="exit" className="w-full h-full">
                            <Outlet />
                        </motion.div>
                    </AnimatePresence>
                </main>
            </div>
        </div>
    );
}
