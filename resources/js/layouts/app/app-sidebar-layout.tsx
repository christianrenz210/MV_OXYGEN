import { AppContent } from '@/components/app-content';
import { AppShell } from '@/components/app-shell';
import { AppSidebar } from '@/components/app-sidebar';
import { AppSidebarHeader } from '@/components/app-sidebar-header';
import { LoginAlertModal } from '@/components/login-alert-modal';
import { WelcomeModal } from '@/components/welcome-modal';
import { UserSidebar } from '@/components/user-sidebar';
import { RiderSidebar } from '@/components/rider-sidebar';
import { SupplierSidebar } from '@/components/supplier-sidebar';
import { usePage } from '@inertiajs/react';
import { type BreadcrumbItem, type SharedData } from '@/types';

export default function AppSidebarLayout({ children, breadcrumbs = [] }: { children: React.ReactNode; breadcrumbs?: BreadcrumbItem[] }) {
    const { auth } = usePage<SharedData>().props;
    const user = auth?.user;
    
    // Check if user is admin using same logic as User model's isAdmin() method
    const isAdmin = user?.role === 'admin' || 
                   (user?.email && (
                       user.email === 'admin@example.com' ||
                       user.email === 'admin@mvoxygen.com' ||
                       user.email === 'superadmin@mvoxygen.com' ||
                       user.email.endsWith('@admin.mvoxygen.com')
                   ));

    // Shared pages (settings, notifications…) keep each role's own menu. Every
    // non-admin used to get the customer's, so a rider on Settings saw
    // New Request, My Rentals and History.
    const RoleSidebar = user?.role === 'rider' ? RiderSidebar : user?.role === 'supplier' || user?.role === 'vendor' ? SupplierSidebar : UserSidebar;

    if (!isAdmin) {
        return (
            <AppShell variant="sidebar">
                <RoleSidebar />
                <AppContent variant="sidebar">
                    <AppSidebarHeader breadcrumbs={breadcrumbs} />
                    {children}
                </AppContent>
                {/* Renders only for customers and the admin: other staff never receive the prop. */}
                <LoginAlertModal />
                <WelcomeModal />
            </AppShell>
        );
    }

    return (
        <AppShell variant="sidebar">
            <AppSidebar />
            <AppContent variant="sidebar">
                <AppSidebarHeader breadcrumbs={breadcrumbs} />
                {children}
            </AppContent>
            {/* The admin's login code shown here while another device waits for it. */}
            <LoginAlertModal />
            <WelcomeModal />
        </AppShell>
    );
}
