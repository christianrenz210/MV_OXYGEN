import { LucideIcon } from 'lucide-react';

export interface Auth {
    user: User;
}

export interface BreadcrumbItem {
    title: string;
    href: string;
}

export interface NavGroup {
    // No title: the items sit above the first heading (the admin's Dashboard).
    title?: string;
    items: NavItem[];
}

export interface NavSubItem {
    title: string;
    url: string;
    icon?: LucideIcon | null;
}

export interface NavItem {
    title: string;
    url: string;
    icon?: LucideIcon | null;
    isActive?: boolean;
    disabled?: boolean;
    // Turns the item into an expandable menu (My Rentals → View Rentals, Refills).
    subItems?: NavSubItem[];
    // A count beside the title (rental requests waiting for review), and what
    // it counts, for screen readers and the collapsed sidebar's tooltip.
    badge?: number;
    badgeLabel?: string;
}

export interface SharedData {
    name: string;
    quote: { message: string; author: string };
    auth: Auth;
    flash?: {
        success?: string;
        error?: string;
    };
    [key: string]: unknown;
}

export interface User {
    id: number;
    name: string;
    email: string;
    role?: string;
    avatar?: string;
    profile_image?: string;
    email_verified_at: string | null;
    created_at: string;
    updated_at: string;
    [key: string]: unknown; // This allows for additional properties...
}
