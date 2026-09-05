import { NavFooter } from '@/components/nav-footer';
import { NavMain } from '@/components/nav-main';
import { NavUser } from '@/components/nav-user';
import { Sidebar, SidebarContent, SidebarFooter, SidebarHeader, SidebarMenu, SidebarMenuButton, SidebarMenuItem } from '@/components/ui/sidebar';
import { type NavItem } from '@/types';
import { Link } from '@inertiajs/react';
import { Home, Truck, ClipboardList } from 'lucide-react';
import AppLogo from './app-logo';

const riderNavItems: NavItem[] = [
    {
        title: 'Dashboard',
        url: '/rider/dashboard',
        icon: Home,
    },
    {
        title: 'My Deliveries',
        url: '/rider/dashboard',
        icon: Truck,
    },
    {
        title: 'Delivery History',
        url: '/rider/dashboard',
        icon: ClipboardList,
    },
];

const footerNavItems: NavItem[] = [
    // Repository and documentation items removed
];

export function RiderSidebar() {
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
                <NavMain items={riderNavItems} />
            </SidebarContent>

            <SidebarFooter>
                <NavFooter items={footerNavItems} className="mt-auto" />
                <NavUser />
            </SidebarFooter>
        </Sidebar>
    );
}
