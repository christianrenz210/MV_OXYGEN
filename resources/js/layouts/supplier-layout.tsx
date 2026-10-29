import { ReactNode } from 'react';
import { SidebarProvider, SidebarInset, SidebarTrigger } from '@/components/ui/sidebar';
import { SupplierSidebar } from '@/components/supplier-sidebar';
import { ThemeToggle } from '@/components/theme-toggle';
import { HeaderUserMenu } from '@/components/header-user-menu';
import { WelcomeModal } from '@/components/welcome-modal';

interface SupplierLayoutProps {
    children: ReactNode;
}

export default function SupplierLayout({ children }: SupplierLayoutProps) {
    return (
        <SidebarProvider>
            <SupplierSidebar />
            <SidebarInset>
                <header className="flex h-14 min-w-0 shrink-0 items-center gap-3 border-b px-3 sm:h-16 sm:px-6">
                    <SidebarTrigger className="-ml-1 h-12 w-12 sm:h-7 sm:w-7 [&_svg]:!h-7 [&_svg]:!w-7 sm:[&_svg]:!h-4 sm:[&_svg]:!w-4" />
                    <span className="truncate text-sm font-semibold sm:text-base">Supplier Portal</span>
                    <div className="ml-auto flex items-center gap-2">
                        <ThemeToggle />
                        <HeaderUserMenu />
                    </div>
                </header>
                <main className="min-w-0 flex-1 overflow-x-hidden p-3 sm:p-6">
                    {children}
                </main>
            </SidebarInset>
            <WelcomeModal />
        </SidebarProvider>
    );
}
