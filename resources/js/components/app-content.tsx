import { SidebarInset } from '@/components/ui/sidebar';
import * as React from 'react';

interface AppContentProps extends React.ComponentProps<'div'> {
    variant?: 'header' | 'sidebar' | 'full';
}

export function AppContent({ variant = 'header', children, ...props }: AppContentProps) {
    if (variant === 'sidebar') {
        return <SidebarInset className="min-w-0" {...props}>{children}</SidebarInset>;
    }

    if (variant === 'full') {
        return (
            <main className="flex h-full w-full min-w-0 flex-1 flex-col gap-4" {...props}>
                {children}
            </main>
        );
    }

    return (
        <main className="mx-auto flex h-full w-full min-w-0 max-w-7xl flex-1 flex-col gap-4 rounded-xl" {...props}>
            {children}
        </main>
    );
}
