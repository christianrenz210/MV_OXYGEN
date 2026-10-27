/** The drive from the store to a delivery (app/Services/TravelEstimate.php). */
export interface TravelEta {
    km: number;
    minutes: number;
    /** "≈ 25 min · 12.3 km" */
    label: string;
    /** "2:45 PM", once the rider has started. */
    arrival: string | null;
    /** "route" from the road router, "estimate" from the straight line. */
    source: 'route' | 'estimate';
}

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
    /** A delivery: what to collect from the customer (RentalRequest::collection()). Null for a return pickup. */
    collection: {
        method: 'cash' | 'gcash';
        amount: number;
        cash_amount: number | null;
        change: number;
        collect: number;
        balance_later: number;
    } | null;
    /** An open delivery: the drive from the store (TravelEstimate), with the arrival time once on the way. */
    eta?: TravelEta | null;
    /** Position in today's route (dashboard only). */
    sequence?: number;
}

export type TaskTab = 'all' | 'delivery' | 'pickup';
