import type { ReactNode } from 'react';

export type StatTone = 'info' | 'ok' | 'warn' | 'bad';

/** The redesign's icon tiles: info blue, ok green, warn orange, bad red, in light and navy dark. */
export const STAT_TONES: Record<StatTone, string> = {
    info: 'bg-blue-100 text-blue-700 dark:bg-[rgba(118,146,255,.2)] dark:text-[#ABD2FA]',
    ok: 'bg-green-100 text-green-700 dark:bg-[rgba(110,231,160,.14)] dark:text-[#6EE7A0]',
    warn: 'bg-orange-100 text-orange-700 dark:bg-[rgba(253,186,116,.16)] dark:text-[#FDBA74]',
    bad: 'bg-red-100 text-red-700 dark:bg-[rgba(252,165,165,.16)] dark:text-[#FCA5A5]',
};

/**
 * A figure card from the redesign: label, number, a line under it, and the
 * icon in a tinted square on the right. With `onClick` it is a filter tab:
 * `active` outlines the one chosen.
 */
export function StatTile({
    label,
    value,
    sub,
    icon,
    tone = 'info',
    active = false,
    onClick,
    className = '',
}: {
    label: string;
    value: ReactNode;
    sub?: ReactNode;
    icon?: ReactNode;
    tone?: StatTone;
    active?: boolean;
    onClick?: () => void;
    className?: string;
}) {
    const body = (
        <>
            <span className="min-w-0">
                <span className="block text-[13px] text-gray-500 dark:text-gray-400">{label}</span>
                <span className="my-1.5 block text-[28px] font-bold leading-none tabular-nums text-gray-900 dark:text-gray-100">{value}</span>
                {sub && <span className="block text-xs text-gray-500 dark:text-gray-400">{sub}</span>}
            </span>
            {icon && <span className={`flex h-9 w-9 flex-none items-center justify-center rounded-[10px] [&_svg]:h-[18px] [&_svg]:w-[18px] ${STAT_TONES[tone]}`}>{icon}</span>}
        </>
    );
    const base = `flex items-start justify-between gap-3 rounded-xl border bg-white p-[18px] text-left shadow-[0_1px_2px_rgba(17,24,39,.04)] dark:bg-gray-800 ${className}`;

    if (!onClick) {
        return <div className={`${base} border-gray-200 dark:border-gray-700`}>{body}</div>;
    }

    return (
        <button
            type="button"
            onClick={onClick}
            aria-pressed={active}
            className={`${base} transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                active
                    ? 'border-blue-600 ring-1 ring-inset ring-blue-600 dark:border-blue-400 dark:ring-blue-400'
                    : 'border-gray-200 hover:border-gray-300 dark:border-gray-700 dark:hover:border-gray-600'
            }`}
        >
            {body}
        </button>
    );
}
