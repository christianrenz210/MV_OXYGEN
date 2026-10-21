import { NavGroups } from '@/components/nav-groups';
import { Sidebar, SidebarContent, SidebarHeader, SidebarMenu, SidebarMenuButton, SidebarMenuItem } from '@/components/ui/sidebar';
import { type NavGroup } from '@/types';
import { Link } from '@inertiajs/react';
import { ClipboardList, FileCheck, History, Home, Settings } from 'lucide-react';

// Section K: the rider works from assigned tasks. Deliveries and Return
// Pickups are the tabs on Assigned Tasks, not separate menu items.
const groups: NavGroup[] = [
    { items: [{ title: 'Dashboard', url: '/rider/dashboard', icon: Home }] },
    {
        title: 'Deliveries',
        items: [
            { title: 'Assigned Tasks', url: '/rider/tasks', icon: ClipboardList },
            { title: 'Delivery History', url: '/rider/history', icon: History },
        ],
    },
    {
        title: 'Account',
        items: [
            { title: 'My Requirements', url: '/my-requirements', icon: FileCheck },
            { title: 'Settings', url: '/settings/profile', icon: Settings },
        ],
    },
];

/** The rider's sidebar, drawn like the admin's: grouped pages, the current one as a white pill. */
export function RiderSidebar() {
    return (
        <Sidebar collapsible="icon" variant="sidebar" className="group-data-[side=left]:border-r-0">
            <SidebarHeader className="px-3.5 pt-[18px] pb-0 group-data-[collapsible=icon]:px-2">
                <SidebarMenu>
                    <SidebarMenuItem>
                        <SidebarMenuButton
                            size="lg"
                            asChild
                            className="h-auto gap-2.5 px-1.5 py-1 ring-white/70 hover:bg-white/10 hover:text-sidebar-foreground active:bg-white/15 active:text-sidebar-foreground"
                        >
                            <Link href="/rider/dashboard" prefetch>
                                <span className="flex size-[38px] shrink-0 items-center justify-center overflow-hidden rounded-full bg-white p-0.5 group-data-[collapsible=icon]:size-8">
                                    <img src="/images/mv-oxygen-logo.png" alt="" className="size-full object-contain" />
                                </span>
                                <span className="grid flex-1 text-left leading-tight">
                                    <span className="truncate text-sm font-bold">MV Oxygen Trading</span>
                                    <span className="text-sidebar-muted truncate text-[11px]">Rider portal</span>
                                </span>
                            </Link>
                        </SidebarMenuButton>
                    </SidebarMenuItem>
                </SidebarMenu>
            </SidebarHeader>

            <SidebarContent className="gap-[18px] px-3.5 pt-[18px] pb-2 group-data-[collapsible=icon]:px-2">
                <NavGroups groups={groups} />
            </SidebarContent>
        </Sidebar>
    );
}
