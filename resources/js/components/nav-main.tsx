import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import {
    SidebarGroup,
    SidebarGroupLabel,
    SidebarMenu,
    SidebarMenuButton,
    SidebarMenuItem,
    SidebarMenuSub,
    SidebarMenuSubButton,
    SidebarMenuSubItem,
} from '@/components/ui/sidebar';
import { type NavItem } from '@/types';
import { Link, usePage } from '@inertiajs/react';
import { ChevronDown } from 'lucide-react';
import { useEffect, useState } from 'react';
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
                {items.map((item) => {
                    if (item.subItems?.length) {
                        return (
                            <ExpandableNavItem
                                key={item.title}
                                item={item}
                                currentUrl={currentUrl}
                                isActive={item.url === activeUrl || item.subItems.some((sub) => sub.url === currentUrl)}
                            />
                        );
                    }

                    return (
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
                    );
                })}
            </SidebarMenu>
        </SidebarGroup>
    );
}

/**
 * An item with subItems (My Rentals) toggles in place instead of navigating.
 * It opens automatically whenever one of its sub-pages is the current page.
 */
function ExpandableNavItem({ item, currentUrl, isActive }: { item: NavItem; currentUrl: string; isActive: boolean }) {
    const childActive = item.subItems?.some((sub) => sub.url === currentUrl) ?? false;
    const [open, setOpen] = useState(childActive);

    useEffect(() => {
        if (childActive) {
            setOpen(true);
        }
    }, [childActive, currentUrl]);

    return (
        <Collapsible open={open} onOpenChange={setOpen} asChild>
            <SidebarMenuItem>
                <CollapsibleTrigger asChild>
                    <SidebarMenuButton isActive={isActive}>
                        {item.icon && <item.icon />}
                        <span className="flex-1">{item.title}</span>
                        <ChevronDown
                            aria-hidden="true"
                            className={`ml-auto h-4 w-4 shrink-0 transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
                        />
                    </SidebarMenuButton>
                </CollapsibleTrigger>
                <CollapsibleContent className="overflow-hidden duration-200 data-[state=closed]:animate-out data-[state=open]:animate-in data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0">
                    <SidebarMenuSub>
                        {item.subItems?.map((sub) => (
                            <SidebarMenuSubItem key={sub.title}>
                                <SidebarMenuSubButton asChild isActive={sub.url === currentUrl}>
                                    <Link href={sub.url} prefetch className="flex items-center gap-2">
                                        {sub.icon && <sub.icon />}
                                        <span>{sub.title}</span>
                                    </Link>
                                </SidebarMenuSubButton>
                            </SidebarMenuSubItem>
                        ))}
                    </SidebarMenuSub>
                </CollapsibleContent>
            </SidebarMenuItem>
        </Collapsible>
    );
}
