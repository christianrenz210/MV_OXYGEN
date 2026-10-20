import { SidebarGroup, SidebarGroupLabel, SidebarMenu, SidebarMenuButton, SidebarMenuItem } from '@/components/ui/sidebar';
import { type NavGroup } from '@/types';
import { usePage } from '@inertiajs/react';

// The admin sidebar: pages under small headings (Rentals, Stock, Insights,
// System), the current page as a white pill, and a count where work waits.
export function NavGroups({ groups }: { groups: NavGroup[] }) {
    const page = usePage();
    const currentUrl = page.url?.split('?')[0] || '';
    const items = groups.flatMap((group) => group.items);
    // One item lights up: the exact page, else the closest parent section
    // (Settings on Settings → Security, Rentals on a rental's page).
    const activeUrl =
        items.find((i) => i.url === currentUrl)?.url ??
        items.filter((i) => i.url !== '/' && currentUrl.startsWith(`${i.url}/`)).sort((a, b) => b.url.length - a.url.length)[0]?.url;

    return (
        <>
            {groups.map((group, index) => (
                <SidebarGroup key={group.title ?? index} className="p-0">
                    {group.title && (
                        <SidebarGroupLabel className="text-sidebar-label h-auto px-2.5 pb-1.5 text-[11px] font-bold tracking-[0.08em] uppercase group-data-[collapsible=icon]:hidden">
                            {group.title}
                        </SidebarGroupLabel>
                    )}
                    <SidebarMenu className="gap-0.5">
                        {group.items.map((item) => (
                            <SidebarMenuItem key={item.title}>
                                <SidebarMenuButton
                                    asChild
                                    isActive={item.url === activeUrl}
                                    tooltip={item.badge ? `${item.title} · ${item.badge} ${item.badgeLabel ?? ''}`.trim() : item.title}
                                    className="hover:text-sidebar-foreground active:text-sidebar-foreground data-[active=true]:bg-sidebar-primary data-[active=true]:text-sidebar-primary-foreground data-[active=true]:hover:bg-sidebar-primary data-[active=true]:hover:text-sidebar-primary-foreground h-[42px] gap-3 rounded-[10px] px-2.5 text-sm font-semibold ring-white/70 group-data-[collapsible=icon]:p-1.5! hover:bg-white/10 active:bg-white/15 data-[active=true]:font-semibold [&>svg]:size-5"
                                >
                                    <a href={item.url}>
                                        {item.icon && <item.icon />}
                                        <span className="flex-1">{item.title}</span>
                                        {item.badge ? (
                                            <span className="rounded-full bg-[#FDBA74] px-2 py-0.5 text-[11px] leading-4 font-bold text-[#7C2D12] tabular-nums group-data-[collapsible=icon]:hidden">
                                                {item.badge}
                                                {item.badgeLabel && <span className="sr-only"> {item.badgeLabel}</span>}
                                            </span>
                                        ) : null}
                                    </a>
                                </SidebarMenuButton>
                                {item.badge ? (
                                    // Collapsed to icons there is no room for the number; a dot says it.
                                    <span
                                        aria-hidden="true"
                                        className="pointer-events-none absolute top-1 right-1 hidden size-2 rounded-full bg-[#FDBA74] group-data-[collapsible=icon]:block"
                                    />
                                ) : null}
                            </SidebarMenuItem>
                        ))}
                    </SidebarMenu>
                </SidebarGroup>
            ))}
        </>
    );
}
