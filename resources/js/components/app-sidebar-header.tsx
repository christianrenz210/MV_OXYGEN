import { Breadcrumbs } from '@/components/breadcrumbs';
import { SidebarTrigger } from '@/components/ui/sidebar';
import { type BreadcrumbItem as BreadcrumbItemType } from '@/types';
import { Search } from 'lucide-react';
import { Notifications } from '@/components/notifications';
import { LowStockWarning } from '@/components/low-stock-warning';
import { LowStockModal } from '@/components/low-stock-modal';
import { ThemeToggle } from '@/components/theme-toggle';
import { HeaderUserMenu } from '@/components/header-user-menu';

export function AppSidebarHeader({ breadcrumbs = [] }: { breadcrumbs?: BreadcrumbItemType[] }) {
    return (
        <>
            {/* The redesign's top bar: a white (navy in dark) surface with a line under it. */}
            <header className="bg-card border-border sticky top-0 z-20 flex h-16 min-w-0 shrink-0 items-center gap-2 border-b px-3 transition-[width,height] ease-linear group-has-data-[collapsible=icon]/sidebar-wrapper:h-12 sm:px-6 md:px-4">
                <div className="flex min-w-0 items-center gap-2">
                    <SidebarTrigger className="-ml-1 h-12 w-12 sm:h-7 sm:w-7 [&_svg]:!h-7 [&_svg]:!w-7 sm:[&_svg]:!h-4 sm:[&_svg]:!w-4" />
                    <div className="flex min-w-0 items-center gap-2">
                        <img
                            src="/images/mv-oxygen-logo.png"
                            alt="MV Oxygen Trading Logo"
                            className="w-8 h-8"
                        />
                        <div className="hidden min-w-0 sm:block">
                            <Breadcrumbs breadcrumbs={breadcrumbs} />
                        </div>
                    </div>
                </div>

                {/* Search Bar - Center */}
                {/* <div className="flex-1 flex justify-center">
                    <div className="relative max-w-md w-full">
                        <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-4 h-4" />
                        <input
                            type="text"
                            placeholder="Search..."
                            className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                        />
                    </div>
                </div> */}

                {/* Notifications & User Menu - Right */}
                <div className="flex items-center gap-2 ml-auto">
                    <ThemeToggle variant="pill" />
                    <Notifications />
                    <LowStockWarning />
                    <LowStockModal />
                    <HeaderUserMenu />
                </div>
            </header>
        </>
    );
}
