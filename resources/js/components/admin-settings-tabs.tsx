import { Link } from '@inertiajs/react';
import { Settings, ShieldCheck } from 'lucide-react';

/** Admin Settings sections: General (profile, two-factor, backups) and Security (visitors, IPs). */
export function AdminSettingsTabs({ active }: { active: 'general' | 'security' }) {
    const tabs = [
        { key: 'general', label: 'General', href: '/admin/settings', icon: <Settings className="h-4 w-4" /> },
        { key: 'security', label: 'Security', href: '/admin/settings/security', icon: <ShieldCheck className="h-4 w-4" /> },
    ] as const;

    return (
        <nav className="flex gap-1 border-b border-gray-200 dark:border-gray-700" aria-label="Settings sections">
            {tabs.map((t) => (
                <Link
                    key={t.key}
                    href={t.href}
                    aria-current={active === t.key ? 'page' : undefined}
                    className={`-mb-px inline-flex items-center gap-1.5 border-b-2 px-4 py-2.5 text-sm font-medium ${
                        active === t.key
                            ? 'border-blue-600 text-blue-700 dark:border-blue-400 dark:text-blue-300'
                            : 'border-transparent text-gray-600 hover:border-gray-300 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200'
                    }`}
                >
                    {t.icon} {t.label}
                </Link>
            ))}
        </nav>
    );
}
