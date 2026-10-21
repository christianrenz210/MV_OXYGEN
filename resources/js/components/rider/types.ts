/** One trip a rider makes, as RiderController::present() sends it. */
export interface RiderTask {
    id: number;
    code: string;
    type: 'delivery' | 'pickup';
    status: 'assigned' | 'in_progress' | 'completed' | 'failed' | 'cancelled';
    scheduled_date: string;
    scheduled_label: string;
    overdue: boolean;
    rental_no: string;
    tracking_number: string | null;
    recipient: string | null;
    customer_name: string | null;
    contact: string | null;
    address: string | null;
    tank_type: string;
    quantity: number;
    tank_ids: string[];
    notes: string | null;
    lat: number | null;
    lng: number | null;
    started_at: string | null;
    completed_at: string | null;
    failed_at: string | null;
    failed_reason: string | null;
    failed_note: string | null;
    pod_signed_by: string | null;
    pod_notes: string | null;
    pod_photo_url: string | null;
    /** Position in today's route (dashboard only). */
    sequence?: number;
}

export type TaskTab = 'all' | 'delivery' | 'pickup';

/** Google Maps turn-by-turn directions from where the rider is: the saved pin when there is one, else the address. */
export const mapsUrl = (t: Pick<RiderTask, 'lat' | 'lng' | 'address'>) =>
    t.lat !== null && t.lng !== null
        ? `https://www.google.com/maps/dir/?api=1&destination=${t.lat},${t.lng}&travelmode=driving`
        : `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(t.address ?? '')}&travelmode=driving`;
