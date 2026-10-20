import { NavUser } from '@/components/nav-user';
import {
    Sidebar,
    SidebarContent,
    SidebarFooter,
    SidebarGroup,
    SidebarGroupLabel,
    SidebarHeader,
    SidebarMenu,
    SidebarMenuButton,
    SidebarMenuItem,
} from '@/components/ui/sidebar';
import { Link, usePage } from '@inertiajs/react';
import { ClipboardList, FileCheck, History, Home, PackageCheck, Settings, Truck, type LucideIcon } from 'lucide-react';
import AppLogo from './app-logo';

interface RiderNavItem {
    title: string;
    url: string;
    icon: LucideIcon;
    /** Which page (and ?type=) lights this item up. */
    match: (path: string, type: string | null) => boolean;
}

// Section K: the rider works from assigned tasks. No New Request, My Rentals
// or History — those are the customer's.
const riderNavItems: RiderNavItem[] = [
    { title: 'Dashboard', url: '/rider/dashboard', icon: Home, match: (p) => p === '/rider/dashboard' },
    { title: 'Assigned Tasks', url: '/rider/tasks', icon: ClipboardList, match: (p, t) => p === '/rider/tasks' && !t },
    { title: 'Deliveries', url: '/rider/tasks?type=delivery', icon: Truck, match: (p, t) => p === '/rider/tasks' && t === 'delivery' },
    { title: 'Return Pickups', url: '/rider/tasks?type=pickup', icon: PackageCheck, match: (p, t) => p === '/rider/tasks' && t === 'pickup' },
    { title: 'Delivery History', url: '/rider/history', icon: History, match: (p) => p === '/rider/history' },
    { title: 'My Requirements', url: '/my-requirements', icon: FileCheck, match: (p) => p === '/my-requirements' },
    { title: 'Settings', url: '/settings/profile', icon: Settings, match: (p) => p.startsWith('/settings') },
];

export function RiderSidebar() {
    const url = usePage().url;
    const [path, search] = url.split('?');
    const type = new URLSearchParams(search ?? '').get('type');

    return (
        <Sidebar collapsible="icon" variant="inset">
            <SidebarHeader>
                <SidebarMenu>
                    <SidebarMenuItem>
                        <SidebarMenuButton size="lg" asChild>
                            <Link href="/rider/dashboard" prefetch>
                                <AppLogo />
                            </Link>
                        </SidebarMenuButton>
                    </SidebarMenuItem>
                </SidebarMenu>
            </SidebarHeader>

            <SidebarContent>
                <SidebarGroup className="px-2 py-0">
                    <SidebarGroupLabel>Delivery Rider</SidebarGroupLabel>
                    <SidebarMenu>
                        {riderNavItems.map((item) => (
                            <SidebarMenuItem key={item.title}>
                                <SidebarMenuButton asChild isActive={item.match(path, type)} tooltip={{ children: item.title }}>
                                    <Link href={item.url} prefetch>
                                        <item.icon />
                                        <span>{item.title}</span>
                                    </Link>
                                </SidebarMenuButton>
                            </SidebarMenuItem>
                        ))}
                    </SidebarMenu>
                </SidebarGroup>
            </SidebarContent>

            <SidebarFooter>
                <NavUser />
            </SidebarFooter>
        </Sidebar>
    );
}
