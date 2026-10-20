import { Bike, ShoppingCart } from 'lucide-react';
import { useState } from 'react';
import { storageUrl } from '@/utils/storage';

/** Small pieces shared by Admin → Staff (the list and each staff member's page). */

export function initials(name: string) {
    return name.split(' ').filter(Boolean).map((p) => p[0]).join('').slice(0, 2).toUpperCase();
}

export function StaffAvatar({ name, image, size = 'h-10 w-10' }: { name: string; image: string | null; size?: string }) {
    const [failed, setFailed] = useState(false);
    if (image && !failed) {
        return <img src={storageUrl(image)} alt={name} onError={() => setFailed(true)} className={`${size} shrink-0 rounded-full object-cover`} />;
    }
    return (
        <div className={`${size} flex shrink-0 items-center justify-center rounded-full bg-indigo-100 text-sm font-bold text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300`}>
            {initials(name)}
        </div>
    );
}

export function RoleBadge({ role, label }: { role: string; label: string }) {
    const Icon = role === 'rider' ? Bike : ShoppingCart;
    const tone = role === 'rider'
        ? 'bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-300'
        : 'bg-violet-100 text-violet-800 dark:bg-violet-900/40 dark:text-violet-300';
    return (
        <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${tone}`}>
            <Icon className="h-3.5 w-3.5" /> {label}
        </span>
    );
}

export type ChipTone = 'red' | 'gray' | 'amber' | 'blue' | 'green';

export function Chip({ tone, title, children }: { tone: ChipTone; title?: string; children: React.ReactNode }) {
    const tones: Record<ChipTone, string> = {
        red: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300',
        gray: 'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-300',
        amber: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300',
        blue: 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300',
        green: 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300',
    };
    return <span title={title} className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${tones[tone]}`}>{children}</span>;
}
