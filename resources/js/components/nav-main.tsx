import { SidebarGroup, SidebarGroupLabel, SidebarMenu, SidebarMenuButton, SidebarMenuItem } from '@/components/ui/sidebar';
import { type NavItem } from '@/types';
import { Link, usePage } from '@inertiajs/react';
import { Badge } from '@/components/ui/badge';

export function NavMain({ items = [] }: { items: NavItem[] }) {
    const page = usePage();
    const currentUrl = page.url?.split('?')[0] || '';
    // One item lights up: the exact page, else the closest parent section
    // (Settings on Settings → Security, Rentals on a rental's page).
    const activeUrl =
        items.find((i) => i.url === currentUrl)?.url ??
        items
            .filter((i) => i.url !== '/' && currentUrl.startsWith(`${i.url}/`))
            .sort((a, b) => b.url.length - a.url.length)[0]?.url;
    
    return (
        <SidebarGroup className="px-2 py-0">
            <SidebarGroupLabel>Platform</SidebarGroupLabel>
            <SidebarMenu>
                {items.map((item) => (
                    <SidebarMenuItem key={item.title}>
                        {item.disabled ? (
                            <SidebarMenuButton className="opacity-50 cursor-not-allowed">
                                {item.icon && <item.icon />}
                                <span className="flex-1">{item.title}</span>
                                <Badge variant="secondary" className="text-xs">
                                    Soon
                                </Badge>
                            </SidebarMenuButton>
                        ) : (
                            <SidebarMenuButton 
                                asChild
                                isActive={item.url === activeUrl}
                            >
                                <a href={item.url} className="flex items-center gap-2 no-underline text-inherit">
                                    {item.icon && <item.icon className="w-4 h-4" />}
                                    <span>{item.title}</span>
                                </a>
                            </SidebarMenuButton>
                        )}
                    </SidebarMenuItem>
                ))}
            </SidebarMenu>
        </SidebarGroup>
    );
}
