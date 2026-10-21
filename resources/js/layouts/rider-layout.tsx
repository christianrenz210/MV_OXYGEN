import { ReactNode, useEffect } from 'react';
import { usePage } from '@inertiajs/react';
import { toast } from 'sonner';
import { SidebarProvider, SidebarInset, SidebarTrigger } from '@/components/ui/sidebar';
import { RiderSidebar } from '@/components/rider-sidebar';
import { ThemeToggle } from '@/components/theme-toggle';
import { HeaderUserMenu } from '@/components/header-user-menu';

interface RiderLayoutProps {
    children: ReactNode;
}

export default function RiderLayout({ children }: RiderLayoutProps) {
    // Start, delivered, failed… every rider action answers with a flash message.
    const flash = usePage<{ flash?: { success?: string | null; error?: string | null } }>().props.flash;
    useEffect(() => {
        if (flash?.success) toast.success(flash.success);
        if (flash?.error) toast.error(flash.error);
    }, [flash?.success, flash?.error]);

    return (
        <SidebarProvider>
            <RiderSidebar />
            <SidebarInset>
                <header className="flex h-14 min-w-0 shrink-0 items-center gap-3 border-b px-3 sm:h-16 sm:px-6">
                    <SidebarTrigger className="-ml-1 h-12 w-12 sm:h-7 sm:w-7 [&_svg]:!h-7 [&_svg]:!w-7 sm:[&_svg]:!h-4 sm:[&_svg]:!w-4" />
                    <span className="truncate text-sm font-semibold sm:text-base">Rider Portal</span>
                    <div className="ml-auto flex items-center gap-2">
                        <ThemeToggle />
                        <HeaderUserMenu />
                    </div>
                </header>
                {/* SidebarInset is already the page's <main>. */}
                <div className="min-w-0 flex-1 overflow-x-hidden bg-gray-50/60 p-3 sm:p-6 dark:bg-transparent">
                    {children}
                </div>
            </SidebarInset>
        </SidebarProvider>
    );
}
