import { NavGroups } from '@/components/nav-groups';
import { Sidebar, SidebarContent, SidebarHeader, SidebarMenu, SidebarMenuButton, SidebarMenuItem } from '@/components/ui/sidebar';
import { type NavGroup, type SharedData } from '@/types';
import { Link, usePage } from '@inertiajs/react';
import { Activity, BarChart3, Building2, ClipboardList, LayoutGrid, Package, RefreshCw, Settings, Truck, UserCog, Users } from 'lucide-react';

// The admin's sidebar (customers, riders and suppliers have their own), laid
// out as in the admin dashboard redesign: pages grouped under headings, with
// the number of rental requests waiting for review beside Rentals.
export function AppSidebar() {
    const { navCounts } = usePage<SharedData & { navCounts?: { pendingRentals: number } | null }>().props;

    const groups: NavGroup[] = [
        {
            items: [{ title: 'Dashboard', url: '/dashboard', icon: LayoutGrid }],
        },
        {
            title: 'Rentals',
            items: [
                { title: 'Rentals', url: '/rentals', icon: ClipboardList, badge: navCounts?.pendingRentals, badgeLabel: 'waiting for review' },
                { title: 'Refills', url: '/refills', icon: RefreshCw },
                { title: 'Customers', url: '/customer', icon: Users },
            ],
        },
        {
            title: 'Stock',
            items: [
                { title: 'Inventory', url: '/inventory', icon: Package },
                { title: 'Suppliers', url: '/suppliers', icon: Building2 },
                { title: 'Purchase Orders', url: '/purchase-order', icon: Truck },
            ],
        },
        {
            title: 'Insights',
            items: [
                { title: 'Reports', url: '/reports', icon: BarChart3 },
                { title: 'Activity Logs', url: '/activity-logs', icon: Activity },
            ],
        },
        {
            title: 'System',
            items: [
                // Cashiers and delivery riders: details, requirements, shifts, deliveries.
                { title: 'Staff', url: '/admin/staff', icon: UserCog },
                { title: 'Settings', url: '/admin/settings', icon: Settings },
            ],
        },
    ];

    return (
        // Full height beside the page, as in the redesign, rather than the
        // inset card that framed every admin page in sidebar blue.
        <Sidebar collapsible="icon" variant="sidebar" className="group-data-[side=left]:border-r-0">
            <SidebarHeader className="px-3.5 pt-[18px] pb-0 group-data-[collapsible=icon]:px-2">
                <SidebarMenu>
                    <SidebarMenuItem>
                        <SidebarMenuButton
                            size="lg"
                            asChild
                            className="hover:text-sidebar-foreground active:text-sidebar-foreground h-auto gap-2.5 px-1.5 py-1 ring-white/70 hover:bg-white/10 active:bg-white/15"
                        >
                            <Link href="/dashboard" prefetch>
                                <span className="flex size-[38px] shrink-0 items-center justify-center overflow-hidden rounded-full bg-white p-0.5 group-data-[collapsible=icon]:size-8">
                                    <img src="/images/mv-oxygen-logo.png" alt="" className="size-full object-contain" />
                                </span>
                                <span className="grid flex-1 text-left leading-tight">
                                    <span className="truncate text-sm font-bold">MV Oxygen Trading</span>
                                    <span className="text-sidebar-muted truncate text-[11px]">Admin panel</span>
                                </span>
                            </Link>
                        </SidebarMenuButton>
                    </SidebarMenuItem>
                </SidebarMenu>
            </SidebarHeader>

            {/* Sized to fit a laptop screen; on a shorter one it still scrolls by wheel, with no scrollbar showing. */}
            <SidebarContent className="gap-3.5 px-3.5 pt-3.5 pb-2 [scrollbar-width:none] group-data-[collapsible=icon]:px-2 [&::-webkit-scrollbar]:hidden">
                <NavGroups groups={groups} />
            </SidebarContent>
        </Sidebar>
    );
}
