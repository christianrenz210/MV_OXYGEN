import { Sun, Moon, Monitor } from 'lucide-react';
import { useAppearance, type Appearance } from '@/hooks/use-appearance';
import { Button } from '@/components/ui/button';

const NEXT: Record<Appearance, Appearance> = {
    light: 'dark',
    dark: 'system',
    system: 'light',
};

const ICONS: Record<Appearance, typeof Sun> = {
    light: Sun,
    dark: Moon,
    system: Monitor,
};

const LABELS: Record<Appearance, string> = {
    light: 'Light mode',
    dark: 'Dark mode',
    system: 'System theme',
};

/**
 * Compact icon button that cycles light -> dark -> system -> light.
 * Drop into any role's header/sidebar for one-click theme switching.
 */
export function ThemeToggle({ className = '' }: { className?: string }) {
    const { appearance, updateAppearance } = useAppearance();
    const Icon = ICONS[appearance];

    return (
        <Button
            variant="ghost"
            size="sm"
            onClick={() => updateAppearance(NEXT[appearance])}
            aria-label={`Current: ${LABELS[appearance]}. Click to change.`}
            title={LABELS[appearance]}
            className={`h-12 w-12 sm:h-9 sm:w-9 p-0 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg ${className}`}
        >
            <Icon className="h-6 w-6 sm:h-5 sm:w-5 text-gray-600 dark:text-gray-300" />
        </Button>
    );
}
