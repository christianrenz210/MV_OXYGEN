<?php

namespace App\Services;

use App\Models\Activity;
use App\Models\DeliveryTask;
use App\Models\Notification;
use App\Models\RentalRequest;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

/**
 * Section K — every move of a rider's trip, from the admin's assignment to a
 * delivered rental, a collected return, or a failed attempt.
 *
 *   Delivery: request Preparing ─ assign ─▶ task Assigned ─ start ─▶ In Progress
 *             (request Out for Delivery, tanks rented) ─ complete ─▶ Completed
 *             (request Delivered, rental Active) — or fail ─▶ Failed (request
 *             back to Preparing, tanks reserved), and the admin assigns again.
 *   Pickup:   request Delivered ─ assignPickup ─▶ Assigned ─ start ─▶ In Progress
 *             ─ complete ─▶ Completed; the admin's Confirm Received (Mark as
 *             Returned) puts the tanks back on the shelf.
 */
class DeliveryDispatch
{
    public function __construct(private TankInventory $inventory, private Geocoder $geocoder)
    {
    }

    /** "Today" for riders is the date in the Philippines; the server runs on UTC. */
    public static function today(): CarbonImmutable
    {
        return CarbonImmutable::now('Asia/Manila')->startOfDay();
    }

    /**
     * Admin: give a prepared order to a rider for a date.
     *
     * @throws DispatchRefused
     */
    public function assign(RentalRequest $request, User $rider, string $date, User $admin): DeliveryTask
    {
        if (! in_array($request->status, ['approved', 'preparing'], true)) {
            throw new DispatchRefused('Only a confirmed or preparing order can be assigned to a rider.');
        }
        // The customer collects a Store Pickup order at the counter.
        if (self::isStorePickup($request)) {
            throw new DispatchRefused('This order is a Store Pickup: the customer collects it at the store, so there is nothing to deliver. Use Release at Store when they come.');
        }
        $this->guardRider($rider);
        $this->guardRiderVerified($rider);
        if ($request->deliveryTasks()->where('type', DeliveryTask::TYPE_DELIVERY)->open()->exists()) {
            throw new DispatchRefused('This order already has a rider. Wait for the delivery or a failed attempt before assigning again.');
        }

        // A tank does not leave until the deposit is covered. Checked here now
        // that the rider, not the admin, starts the trip.
        $minimumDeposit = $request->minimum_release_payment;
        $depositPaid = $request->getBillingSummary()['amount_paid'];
        if ($minimumDeposit > 0 && $depositPaid < $minimumDeposit) {
            throw new DispatchRefused('Cannot assign: deposit of ₱' . number_format($depositPaid, 2) .
                ' is below the ₱' . number_format($minimumDeposit, 2) . ' minimum required before release.');
        }

        $task = DB::transaction(function () use ($request, $rider, $date, $admin) {
            $retry = $request->deliveryTasks()->where('type', DeliveryTask::TYPE_DELIVERY)->exists();
            $task = $this->createTask($request, DeliveryTask::TYPE_DELIVERY, $rider, $date, $admin);
            $request->update(['status' => 'preparing', 'rider_id' => $rider->id]);

            $this->log($admin, $request, $retry ? 'delivery_rescheduled' : 'delivery_assigned',
                "Admin {$admin->name} assigned {$task->code} to rider {$rider->name} for " . $task->scheduled_date->format('M j, Y'));
            $this->notify($rider, 'New Delivery Assigned',
                "{$task->code}: {$request->tank_type} to {$this->recipient($request)} on " . $task->scheduled_date->format('M j'), '/rider/tasks?task=' . $task->id);

            return $task;
        });

        $this->geocoder->pin($request);

        return $task;
    }

    /**
     * Admin: send a rider to collect the tanks of a delivered rental.
     *
     * @throws DispatchRefused
     */
    public function assignPickup(RentalRequest $request, User $rider, string $date, User $admin): DeliveryTask
    {
        if ($request->status !== 'delivered') {
            throw new DispatchRefused('Only a delivered, active rental can have a return pickup.');
        }
        $this->guardRider($rider);
        $this->guardRiderVerified($rider);
        if ($request->deliveryTasks()->where('type', DeliveryTask::TYPE_PICKUP)->whereIn('status', [...DeliveryTask::OPEN_STATUSES, DeliveryTask::STATUS_COMPLETED])->exists()) {
            throw new DispatchRefused('This rental already has a return pickup.');
        }

        $task = DB::transaction(function () use ($request, $rider, $date, $admin) {
            $task = $this->createTask($request, DeliveryTask::TYPE_PICKUP, $rider, $date, $admin);

            $this->log($admin, $request, 'pickup_assigned',
                "Admin {$admin->name} assigned return pickup {$task->code} to rider {$rider->name} for " . $task->scheduled_date->format('M j, Y'));
            $this->notify($rider, 'New Return Pickup Assigned',
                "{$task->code}: collect {$request->tank_type} from {$this->recipient($request)} on " . $task->scheduled_date->format('M j'), '/rider/tasks?task=' . $task->id);
            $this->notifyCustomer($request, 'Return Pickup Scheduled',
                'A rider will collect your ' . $request->tank_type . ' on ' . $task->scheduled_date->format('F j, Y') . '.');

            return $task;
        });

        $this->geocoder->pin($request);

        return $task;
    }

    /** Rider: leave with the tanks (delivery) or set out to collect them (pickup). */
    public function start(DeliveryTask $task, User $rider): void
    {
        $this->guardOwner($task, $rider);
        if ($task->status !== DeliveryTask::STATUS_ASSIGNED) {
            throw new DispatchRefused('This task has already been started.');
        }
        $request = $task->rentalRequest;

        DB::transaction(function () use ($task, $rider, $request) {
            $task->update(['status' => DeliveryTask::STATUS_IN_PROGRESS, 'started_at' => now()]);

            if ($task->isDelivery()) {
                $request->update(['status' => 'in_transit']);
                // The reserved cylinders leave the premises with the rider.
                $this->inventory->markRented($request);
                $this->log($rider, $request, 'delivery_started',
                    "Rider {$rider->name} started delivery {$task->code} for {$request->tank_type} to {$this->recipient($request)}");
                $this->notifyCustomer($request, 'Out for Delivery', "Your delivery for {$request->tank_type} is now out for delivery.");
            } else {
                $this->log($rider, $request, 'pickup_started',
                    "Rider {$rider->name} is on the way to collect {$request->tank_type} ({$task->code})");
                $this->notifyCustomer($request, 'Rider On the Way', "A rider is on the way to collect your {$request->tank_type}.");
            }
        });
    }

    /**
     * Rider: delivered, or collected. Proof is who received / handed over the
     * tanks, with an optional photo and notes.
     *
     * @param  array{pod_signed_by: string, pod_notes?: ?string, pod_photo?: ?string}  $proof
     */
    public function complete(DeliveryTask $task, User $rider, array $proof): void
    {
        $this->guardOwner($task, $rider);
        if ($task->status !== DeliveryTask::STATUS_IN_PROGRESS) {
            throw new DispatchRefused($task->isDelivery() ? 'Start the delivery first.' : 'Start the pickup first.');
        }
        $request = $task->rentalRequest;
        $proof = ['pod_signed_by' => $proof['pod_signed_by'], 'pod_notes' => $proof['pod_notes'] ?? null, 'pod_photo' => $proof['pod_photo'] ?? null];

        DB::transaction(function () use ($task, $rider, $request, $proof) {
            $task->update(['status' => DeliveryTask::STATUS_COMPLETED, 'completed_at' => now()] + $proof);

            if ($task->isDelivery()) {
                // The request keeps its own copy: the customer's tracking page reads it.
                $request->update(['status' => 'delivered', 'pod_delivered_at' => now()] + array_filter($proof, fn ($v) => $v !== null));
                $request->rental?->update(['status' => 'active', 'pickup_date' => $request->rental->pickup_date ?? now()]);
                app(ActiveRentalRequests::class)->complete($request);
                $this->log($rider, $request, 'delivery_completed',
                    "Rider {$rider->name} delivered {$request->tank_type} to {$this->recipient($request)} (received by {$proof['pod_signed_by']})", 'success');
                $this->notifyCustomer($request, 'Delivery Complete', "Your delivery for {$request->tank_type} has been delivered."
                    . ($request->source_rental_id ? '' : ' You can now request refills for this tank.'));
            } else {
                $this->log($rider, $request, 'pickup_completed',
                    "Rider {$rider->name} collected {$request->tank_type} ({$task->code}, handed over by {$proof['pod_signed_by']})", 'success');
                $this->notifyAdmins('Return Picked Up', "{$task->code}: {$rider->name} collected {$request->tank_type}. Confirm when the tanks are received.",
                    "/rentals/{$request->id}");
            }
        });
    }

    /** Rider: the trip did not happen. The admin assigns it again. */
    public function fail(DeliveryTask $task, User $rider, string $reason, ?string $note = null): void
    {
        $this->guardOwner($task, $rider);
        if (! $task->isOpen()) {
            throw new DispatchRefused('This task is already closed.');
        }
        $request = $task->rentalRequest;

        DB::transaction(function () use ($task, $rider, $request, $reason, $note) {
            $task->update([
                'status' => DeliveryTask::STATUS_FAILED,
                'failed_at' => now(),
                'failed_reason' => $reason,
                'failed_note' => $note,
            ]);

            $what = $task->isDelivery() ? 'Delivery' : 'Return pickup';
            if ($task->isDelivery() && $request->status === 'in_transit') {
                // The tanks came back with the rider; they stay held for the retry.
                $request->update(['status' => 'preparing']);
                $this->inventory->backToReserved($request);
            }

            $this->log($rider, $request, $task->isDelivery() ? 'delivery_failed' : 'pickup_failed',
                "{$what} {$task->code} by {$rider->name} failed: {$reason}" . ($note ? " — {$note}" : ''), 'warning');
            $this->notifyAdmins("{$what} Failed", "{$task->code}: {$reason}. Reschedule or reassign it.", "/rentals/{$request->id}");
            $this->notifyCustomer($request, "{$what} Rescheduled",
                $task->isDelivery() ? "We could not deliver your {$request->tank_type} today. We will contact you to reschedule."
                                    : "We could not collect your {$request->tank_type} today. We will contact you to reschedule.");
        });
    }

    /** The admin took the tanks back without the rider: close any open pickup. */
    public function cancelOpenPickups(RentalRequest $request): void
    {
        $request->deliveryTasks()->where('type', DeliveryTask::TYPE_PICKUP)->open()
            ->update(['status' => DeliveryTask::STATUS_CANCELLED, 'updated_at' => now()]);
    }

    /**
     * Older requests were given to a rider at Dispatch, before tasks existed.
     * Their rider still gets a task to act on.
     */
    public function ensureDeliveryTask(RentalRequest $request): ?DeliveryTask
    {
        if (! $request->rider_id || ! in_array($request->status, ['approved', 'preparing', 'in_transit'], true)) {
            return null;
        }

        $open = $request->deliveryTasks()->where('type', DeliveryTask::TYPE_DELIVERY)->open()->reorder()->orderByDesc('id')->first();

        return $open ?? DeliveryTask::create([
            'code' => DeliveryTask::nextCode(DeliveryTask::TYPE_DELIVERY),
            'type' => DeliveryTask::TYPE_DELIVERY,
            'rental_request_id' => $request->id,
            'rider_id' => $request->rider_id,
            'status' => $request->status === 'in_transit' ? DeliveryTask::STATUS_IN_PROGRESS : DeliveryTask::STATUS_ASSIGNED,
            'scheduled_date' => self::today()->toDateString(),
            'started_at' => $request->status === 'in_transit' ? now() : null,
        ]);
    }

    private function createTask(RentalRequest $request, string $type, User $rider, string $date, User $admin): DeliveryTask
    {
        return DeliveryTask::create([
            'code' => DeliveryTask::nextCode($type),
            'type' => $type,
            'rental_request_id' => $request->id,
            'rider_id' => $rider->id,
            'assigned_by' => $admin->id,
            'status' => DeliveryTask::STATUS_ASSIGNED,
            'scheduled_date' => CarbonImmutable::parse($date)->toDateString(),
        ]);
    }

    /**
     * Store Pickup: the customer takes the tanks from the counter. Older
     * requests only say so in the address line.
     */
    public static function isStorePickup(RentalRequest $request): bool
    {
        return $request->fulfillment_method === 'pickup'
            || in_array(trim((string) $request->address), ['Pickup at Store', 'Pickup'], true);
    }

    /**
     * Staff: a Store Pickup order handed over at the counter. The tanks leave
     * and the rental starts, as a delivery would on arrival.
     */
    public function releaseAtStore(RentalRequest $request, User $staff, string $receivedBy): void
    {
        if (! self::isStorePickup($request)) {
            throw new DispatchRefused('Only a Store Pickup order is released at the store. Assign a rider for a delivery.');
        }
        if (! in_array($request->status, ['approved', 'preparing'], true)) {
            throw new DispatchRefused('Only a confirmed or preparing order can be released.');
        }
        $minimumDeposit = $request->minimum_release_payment;
        $depositPaid = $request->getBillingSummary()['amount_paid'];
        if ($minimumDeposit > 0 && $depositPaid < $minimumDeposit) {
            throw new DispatchRefused('Cannot release: deposit of ₱' . number_format($depositPaid, 2) .
                ' is below the ₱' . number_format($minimumDeposit, 2) . ' minimum required before release.');
        }

        DB::transaction(function () use ($request, $staff, $receivedBy) {
            $this->inventory->markRented($request);
            $request->update(['status' => 'delivered', 'pod_delivered_at' => now(), 'pod_signed_by' => $receivedBy]);
            $request->rental?->update(['status' => 'active', 'pickup_date' => $request->rental->pickup_date ?? now()]);
            app(ActiveRentalRequests::class)->complete($request);
            $this->log($staff, $request, 'store_pickup_released',
                "{$staff->name} released {$request->tank_type} at the store to {$receivedBy}", 'success');
            $this->notifyCustomer($request, 'Picked Up', "You picked up your {$request->tank_type} at the store."
                . ($request->source_rental_id ? '' : ' You can now request refills for this tank.'));
        });
    }

    /** A rider is assigned only once an admin has verified their valid ID. */
    private function guardRiderVerified(User $rider): void
    {
        $id = \App\Models\StaffRequirement::where('user_id', $rider->id)->where('requirement', 'valid_id')->first();
        if (! $id || ! $id->verified_at) {
            throw new DispatchRefused("{$rider->name}'s valid ID is not verified yet. Verify it on Admin → Staff before assigning them.");
        }
    }

    private function guardRider(User $rider): void
    {
        if (! $rider->isRider() || ($rider->status && $rider->status !== 'active')) {
            throw new DispatchRefused('Choose an active delivery rider.');
        }
    }

    private function guardOwner(DeliveryTask $task, User $rider): void
    {
        if (! $rider->isRider() || $task->rider_id !== $rider->id) {
            abort(403, 'This task is not assigned to you.');
        }
    }

    private function recipient(RentalRequest $request): string
    {
        return $request->recipient_name ?: ($request->customer?->name ?? 'the customer');
    }

    private function log(User $by, RentalRequest $request, string $action, string $description, string $type = 'info'): void
    {
        Activity::create([
            'user_id' => $by->id,
            'customer_id' => $request->customer_id,
            'rental_request_id' => $request->id,
            'action' => $action,
            'description' => $description,
            'type' => $type,
        ]);
    }

    private function notify(User $user, string $title, string $message, string $link): void
    {
        Notification::create([
            'user_id' => $user->id, 'type' => 'info', 'title' => $title,
            'message' => $message, 'link' => $link, 'read' => false,
        ]);
    }

    private function notifyAdmins(string $title, string $message, string $link): void
    {
        User::where('role', 'admin')->get()->each(fn (User $admin) => $this->notify($admin, $title, $message, $link));
    }

    private function notifyCustomer(RentalRequest $request, string $title, string $message): void
    {
        $customer = $request->customer;
        if (! $customer) {
            return;
        }

        $user = User::where('customer_id', $customer->id)->first() ?? User::where('name', $customer->name)->first();
        if ($user) {
            $this->notify($user, $title, $message, "/user/rentals/{$request->id}");
        }
    }
}
