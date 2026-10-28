/**
 * A rental is active from approval; its tank then goes Waiting for Preparation
 * → Preparing → Out for Delivery → Delivered (RentalRequest::DELIVERY_STATUSES).
 * Refill opens once the tank is delivered.
 */
export type DeliveryStatus = 'waiting' | 'preparing' | 'out_for_delivery' | 'delivered';

export const REFILL_LOCKED_MESSAGE = 'Refill available once your tank is delivered.';

export function deliveryStatusLabel(status: DeliveryStatus | null | undefined, pickup = false): string {
    switch (status) {
        case 'waiting':
            return 'Waiting for Preparation';
        case 'preparing':
            return pickup ? 'Preparing for Pickup' : 'Preparing';
        case 'out_for_delivery':
            return 'Out for Delivery';
        case 'delivered':
            return pickup ? 'Tank picked up' : 'Tank delivered';
        default:
            return '';
    }
}

/** "Active – Waiting for Preparation", "Active – Tank delivered", … */
export function activeRentalLabel(status: DeliveryStatus | null | undefined, pickup = false): string {
    return `Active – ${deliveryStatusLabel(status, pickup)}`;
}
