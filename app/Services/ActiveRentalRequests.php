<?php

namespace App\Services;

use App\Models\Customer;
use App\Models\Rental;
use App\Models\RentalRequest;
use App\Models\Tank;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Collection;
use Illuminate\Validation\ValidationException;

class ActiveRentalRequests
{
    public function customer(User $user): ?Customer
    {
        if ($user->customer_id) {
            return $user->customer;
        }

        // Older accounts have no FK. Fail closed on missing or ambiguous identity.
        if (! $user->phone) {
            return null;
        }
        $matches = Customer::where('name', $user->name)->where('contact_number', $user->phone)
            ->whereNotIn('id', User::whereNotNull('customer_id')->select('customer_id'))->limit(2)->get();

        return $matches->count() === 1 ? $matches->first() : null;
    }

    public function activeRentals(Customer $customer): Builder
    {
        return Rental::where('customer_id', $customer->id)->where('status', 'active')->whereNull('return_date')
            ->whereHas('rentalRequest', fn ($q) => $q->where('customer_id', $customer->id)
                ->where('status', 'delivered')->whereNull('source_rental_id'));
    }

    /** Active since approval, but the tank has not reached the customer yet: no refill until it does. */
    public function awaitingDelivery(Customer $customer): Builder
    {
        return Rental::where('customer_id', $customer->id)->where('status', 'active')->whereNull('return_date')
            ->whereHas('rentalRequest', fn ($q) => $q->where('customer_id', $customer->id)
                ->whereIn('status', ['approved', 'preparing', 'in_transit'])->whereNull('source_rental_id'));
    }

    public function tanks(Rental $rental): Collection
    {
        $tanks = $rental->rentalRequest->tanks;
        // Legacy single-cylinder rentals predate the assignment pivot.
        if ($tanks->isEmpty()) {
            $tank = $rental->tank ?? $rental->rentalRequest->assignedTank;
            $tanks = collect($tank ? [$tank] : []);
        }

        return $tanks->where('status', Tank::STATUS_RENTED)->values();
    }

    public function selection(Customer $customer, int $rentalId, int $tankId): array
    {
        if ($this->awaitingDelivery($customer)->whereKey($rentalId)->exists()) {
            throw ValidationException::withMessages(['tank_id' => 'Refill available once your tank is delivered.']);
        }
        $rental = $this->activeRentals($customer)->whereKey($rentalId)->lockForUpdate()->first();
        $tank = $rental ? $this->tanks($rental)->firstWhere('id', $tankId) : null;
        if (! $tank) {
            throw ValidationException::withMessages(['tank_id' => 'Select a tank from your current active rentals. It may already have been returned.']);
        }

        // Recheck the physical cylinder while holding its lock as well.
        $tank = Tank::whereKey($tank->id)->where('status', Tank::STATUS_RENTED)->lockForUpdate()->first();
        if (! $tank) {
            throw ValidationException::withMessages(['tank_id' => 'This tank is no longer available for a request.']);
        }

        return [$rental, $tank];
    }

    public function quote(Tank $tank, string $option): array
    {
        $type = $tank->type;
        if ($type?->content_price === null || (float) $type->content_price <= 0
            || ($option === 'rental' && ($type->deposit_price === null || (float) $type->deposit_price < 0))) {
            throw ValidationException::withMessages(['request_type' => 'Pricing is not available for this option. Please contact the store.']);
        }
        $content = round((float) $type->content_price, 2);
        $deposit = $option === 'rental' ? round((float) $type->deposit_price, 2) : 0;

        return ['rental_charge' => $content, 'security_deposit' => $deposit, 'delivery_fee' => 0,
            'estimated_total' => round($content + $deposit, 2)];
    }

    /** Fulfil a service on an existing cylinder without creating a second active rental. */
    public function complete(RentalRequest $request): void
    {
        if (! $request->source_rental_id) {
            return;
        }

        $source = $request->sourceRental;
        $this->selection($request->customer, $source->id, $request->tanks()->firstOrFail()->id);
        app(TankInventory::class)->recordRefill($request->tanks()->firstOrFail(), 'Completed request '.$request->tracking_number);
        $request->update(['status' => 'completed']);
        if ($request->request_type === 'rental' && $request->end_date->gt($source->end_date)) {
            $source->update(['end_date' => $request->end_date]);
            $source->rentalRequest->update(['end_date' => $request->end_date]);
        }
    }
}
