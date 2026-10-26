import { Check, Monitor, Moon, Sun } from 'lucide-react';
import { useAppearance, type Appearance } from '@/hooks/use-appearance';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';

const OPTIONS: { value: Appearance; label: string; icon: typeof Sun }[] = [
    { value: 'system', label: 'System', icon: Monitor },
    { value: 'light', label: 'Light', icon: Sun },
    { value: 'dark', label: 'Dark', icon: Moon },
];

/**
 * The theme button in every header: opens a menu of System, Light and Dark
 * with the current one ticked. It used to cycle on each press, so there was
 * no telling which press gave which theme.
 *
 * `pill` is the redesign's top-bar button: the icon and the current theme's
 * name in a rounded outline (the name hides on a phone).
 */
export function ThemeToggle({ className = '', variant = 'icon' }: { className?: string; variant?: 'icon' | 'pill' }) {
    const { appearance, updateAppearance } = useAppearance();
    const current = OPTIONS.find((o) => o.value === appearance) ?? OPTIONS[0];
    const Icon = current.icon;

    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                {variant === 'pill' ? (
                    <button
                        type="button"
                        aria-label={`Theme: ${current.label}. Change theme.`}
                        title={`Theme: ${current.label}`}
                        className={`flex h-[38px] items-center gap-2 rounded-full border border-border bg-muted px-3 text-[13px] font-semibold text-gray-700 transition-colors hover:border-primary dark:text-gray-300 ${className}`}
                    >
                        <Icon className="h-4 w-4" />
                        <span className="hidden sm:inline">{current.label}</span>
                    </button>
                ) : (
                <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`Theme: ${current.label}. Change theme.`}
                    title={`Theme: ${current.label}`}
                    className={`h-12 w-12 sm:h-9 sm:w-9 p-0 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg ${className}`}
                >
                    <Icon className="h-6 w-6 sm:h-5 sm:w-5 text-gray-600 dark:text-gray-300" />
                </Button>
                )}
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44">
                <DropdownMenuLabel className="text-xs font-medium text-muted-foreground">Theme</DropdownMenuLabel>
                <DropdownMenuSeparator />
                {OPTIONS.map(({ value, label, icon: OptionIcon }) => (
                    <DropdownMenuItem key={value} onClick={() => updateAppearance(value)} className="flex items-center gap-2 py-2">
                        <OptionIcon className="h-4 w-4" />
                        <span className="flex-1">{label}</span>
                        {appearance === value && <Check className="h-4 w-4 text-blue-600 dark:text-blue-400" />}
                    </DropdownMenuItem>
                ))}
            </DropdownMenuContent>
        </DropdownMenu>
    );
}
