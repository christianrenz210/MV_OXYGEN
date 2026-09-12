import { ReactNode } from 'react';
import { SidebarProvider, SidebarInset, SidebarTrigger } from '@/components/ui/sidebar';
import { RiderSidebar } from '@/components/rider-sidebar';
import { ThemeToggle } from '@/components/theme-toggle';

interface RiderLayoutProps {
    children: ReactNode;
}

export default function RiderLayout({ children }: RiderLayoutProps) {
    return (
        <SidebarProvider>
            <RiderSidebar />
            <SidebarInset>
                <header className="flex h-14 min-w-0 shrink-0 items-center gap-3 border-b px-3 sm:h-16 sm:px-6">
                    <SidebarTrigger className="-ml-1 h-12 w-12 sm:h-7 sm:w-7 [&_svg]:!h-7 [&_svg]:!w-7 sm:[&_svg]:!h-4 sm:[&_svg]:!w-4" />
                    <span className="truncate text-sm font-semibold sm:text-base">Rider Portal</span>
                    <div className="ml-auto">
                        <ThemeToggle />
                    </div>
                </header>
                <main className="min-w-0 flex-1 overflow-x-hidden p-3 sm:p-6">
                    {children}
                </main>
            </SidebarInset>
        </SidebarProvider>
    );
}
