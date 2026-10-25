/**
 * The payment type as staff and customers see it: Full Payment or Deposit.
 *
 * Older requests were saved as "partial", which is no longer offered. Those
 * read as Deposit while a balance is left (the rest is paid later, as with a
 * Deposit) and as Full Payment once nothing is owed. Only the label changes;
 * the saved type, and how its balance is worked out, stay as they were.
 */
export function paymentTypeLabel(type: string | null | undefined, balanceLeft: number): string {
    if (type === 'deposit') return 'Deposit';
    if (type === 'partial') return balanceLeft > 0 ? 'Deposit' : 'Full Payment';
    return type === 'full' ? 'Full Payment' : '—';
}
