import { Wallet } from 'lucide-react';

/** Where a request paid by Deposit stands (App\Services\DepositPlan::status + terms). */
export interface DepositPlanStatus {
    deposit: number;
    days_out: number;
    periods: number;
    deducted: number;
    balance: number;
    started_at: string | null;
    next_deduction_at: string | null;
    returned: boolean;
    used_up: boolean;
    deduction: number;
    every_days: number;
}

const peso = (n: number) => `₱${Number(n).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const date = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' });

/** The deposit, what has been taken from it, and what comes back on return. */
export default function DepositPlanCard({ plan, audience }: { plan: DepositPlanStatus; audience: 'customer' | 'staff' }) {
    const rows: [string, string, string?][] = [
        ['Deposit', peso(plan.deposit)],
        [
            'Deducted so far',
            peso(plan.deducted),
            `${plan.periods} × ${peso(plan.deduction)} (every ${plan.every_days} days out)`,
        ],
        [plan.returned ? 'Refunded' : audience === 'customer' ? 'Refundable balance' : 'Refund due on return', peso(plan.balance)],
    ];

    return (
        <div className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm dark:border-gray-700 dark:bg-gray-800">
            <h2 className="mb-1 flex items-center gap-2 text-lg font-semibold text-gray-800 dark:text-gray-100">
                <Wallet className="h-5 w-5 text-blue-600" />
                Deposit
            </h2>
            <p className="mb-4 text-sm text-gray-500 dark:text-gray-400">
                No rental charge: {peso(plan.deduction)} is taken from the deposit every {plan.every_days} days the tank is out, and the rest is refunded on
                return.
            </p>

            <dl className="space-y-2 text-sm">
                {rows.map(([label, value, note]) => (
                    <div key={label} className="flex justify-between gap-3">
                        <dt className="text-gray-600 dark:text-gray-300">
                            {label}
                            {note && <span className="block text-xs text-gray-500 dark:text-gray-400">{note}</span>}
                        </dt>
                        <dd className="font-semibold text-gray-800 dark:text-gray-100">{value}</dd>
                    </div>
                ))}
            </dl>

            <p className="mt-4 border-t border-gray-200 pt-3 text-xs text-gray-500 dark:border-gray-700 dark:text-gray-400">
                {!plan.started_at
                    ? `The ${plan.every_days}-day count starts when the tank is delivered or released at the store.`
                    : plan.returned
                      ? `Out ${plan.days_out} days, from ${date(plan.started_at)} until it was returned.`
                      : `Out ${plan.days_out} days since ${date(plan.started_at)}.` +
                        (plan.next_deduction_at ? ` Next ${peso(plan.deduction)} deduction on ${date(plan.next_deduction_at)}.` : '')}
            </p>

            {plan.used_up && !plan.returned && (
                <p className="mt-3 rounded-md bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-900/20 dark:text-amber-300">
                    {audience === 'customer'
                        ? 'Your deposit has been used up. Please return the tank or contact us to add to your deposit.'
                        : 'The deposit is used up. Ask the customer to return the tank or add to the deposit.'}
                </p>
            )}
        </div>
    );
}
