<?php

namespace App\Http\Controllers;

use App\Models\Activity;
use App\Models\RentalRequest;
use App\Models\StoredImage;
use App\Rules\PersonName;
use App\Rules\PhilippineMobileNumber;
use App\Rules\UnusedGcashReference;
use App\Services\ActiveRentalRequests;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;

class UserRefillController extends Controller
{
    public function __construct(private ActiveRentalRequests $rentals) {}

    public function index(Request $request)
    {
        abort_unless($request->user()->isCustomer(), 403);
        $customer = $this->rentals->customer($request->user());
        $activeTanks = $customer ? $this->rentals->activeRentals($customer)
            ->with(['tank.type', 'rentalRequest.tanks.type', 'rentalRequest.assignedTank.type'])->get()
            ->flatMap(fn ($rental) => $this->rentals->tanks($rental)->map(fn ($tank) => [
                'rental_id' => $rental->id,
                'tank_id' => $tank->id,
                'tank_code' => $tank->tank_id,
                'tank_type' => $tank->tank_type,
                'tank_size' => $rental->rentalRequest->tank_size,
                'tracking_number' => $rental->rentalRequest->tracking_number,
                'end_date' => $rental->end_date?->toDateString(),
                'content_price' => $tank->type?->content_price !== null ? (float) $tank->type->content_price : null,
                'deposit_price' => $tank->type?->deposit_price !== null ? (float) $tank->type->deposit_price : null,
                'image' => $tank->type?->image_url ?? $tank->artwork_url,
            ]))->values() : collect();

        // Active from approval, but not refillable until the tank has arrived.
        $waitingRentals = $customer ? $this->rentals->awaitingDelivery($customer)->with('rentalRequest')->get()
            ->map(fn ($rental) => [
                'rental_id' => $rental->id,
                'tank_type' => $rental->rentalRequest->tank_type,
                'tank_size' => $rental->rentalRequest->tank_size,
                'tracking_number' => $rental->rentalRequest->tracking_number,
                'fulfillment_method' => $rental->rentalRequest->fulfillment_method,
                'delivery_status' => $rental->rentalRequest->delivery_status,
            ])->values() : collect();

        return Inertia::render('user/refills/index', [
            'activeTanks' => $activeTanks,
            'waitingRentals' => $waitingRentals,
            // "Refill" on My Rentals opens this page with that rental's tank chosen.
            'selectedRental' => $request->integer('rental') ?: null,
            'profile' => [
                'name' => $customer?->name ?? $request->user()->name,
                'contact_number' => $customer?->contact_number ?? $request->user()->phone,
                'address' => $customer?->address ?? '',
            ],
            'today' => now('Asia/Manila')->toDateString(),
            'recentRequests' => $customer ? RentalRequest::where('customer_id', $customer->id)
                ->whereNotNull('source_rental_id')->latest()->limit(10)
                ->get(['id', 'tracking_number', 'request_type', 'assigned_tank_id', 'status', 'estimated_total']) : [],
        ]);
    }

    public function store(Request $request)
    {
        abort_unless($request->user()->isCustomer(), 403);
        $customer = $this->rentals->customer($request->user());
        abort_unless($customer, 403, 'No customer profile is linked to this account.');

        $rental = $request->input('request_type') === 'rental';
        $delivery = $request->input('fulfillment_method') === 'delivery';
        $data = $request->validate([
            'rental_id' => ['required', 'integer'],
            'tank_id' => ['required', 'integer'],
            'request_type' => ['required', Rule::in(['rental', 'refill'])],
            'fulfillment_method' => ['required', Rule::in(['delivery', 'pickup'])],
            'start_date' => [Rule::excludeIf(! $rental), 'required', 'date_format:Y-m-d', 'after_or_equal:'.now('Asia/Manila')->toDateString()],
            'end_date' => [Rule::excludeIf(! $rental), 'required', 'date_format:Y-m-d', 'after:start_date'],
            'recipient_name' => ['required', 'string', 'max:255', new PersonName],
            'contact_number' => ['required', 'string', new PhilippineMobileNumber],
            'purpose' => ['required', 'string', 'max:1000'],
            'address' => [Rule::excludeIf(! ($rental && $delivery)), 'required', 'string', 'max:500', new \App\Rules\AddressPart()],
            'payment_method' => ['required', Rule::in(['cash', 'gcash'])],
            'amount_paid' => ['required', 'numeric', 'min:0', new \App\Rules\Money()],
            // Cash on Delivery / Pickup: the cash is handed over then, so no amount is asked for now.
            'cash_amount' => ['nullable', 'numeric', 'min:0', new \App\Rules\Money()],
            'reference_number' => ['required_if:payment_method,gcash', 'nullable', 'string', 'max:255', new UnusedGcashReference],
            'payment_receipt' => ['nullable', 'image', 'mimes:jpeg,jpg,png,webp', 'max:8192'],
            'terms_accepted' => ['accepted'],
        ]);

        DB::transaction(function () use ($request, $customer, $data, $rental, $delivery) {
            [$source, $tank] = $this->rentals->selection($customer, $data['rental_id'], $data['tank_id']);
            if (RentalRequest::where('source_rental_id', $source->id)->where('assigned_tank_id', $tank->tank_id)
                ->whereIn('status', ['pending', 'approved', 'preparing', 'in_transit'])->exists()) {
                throw ValidationException::withMessages(['tank_id' => 'This tank already has a request in progress.']);
            }

            $quote = $this->rentals->quote($tank, $data['request_type']);
            if (abs((float) $data['amount_paid'] - $quote['estimated_total']) > 0.001) {
                throw ValidationException::withMessages(['amount_paid' => 'The current total is PHP '.number_format($quote['estimated_total'], 2).'. Refresh the page and review payment.']);
            }
            if ($data['payment_method'] === 'cash' && isset($data['cash_amount']) && (float) $data['cash_amount'] < $quote['estimated_total']) {
                throw ValidationException::withMessages(['cash_amount' => 'Cash must cover the full amount due.']);
            }

            $address = 'Pickup at Store';
            if ($delivery) {
                // Refill + Deliver has no address input. Reuse the rental's destination,
                // or the profile when the original cylinder was picked up at the store.
                $address = $rental ? trim($data['address']) : trim((string) $source->rentalRequest->address);
                if (! $rental && in_array($address, ['', 'Pickup', 'Pickup at Store', 'Picked up at the counter'], true)) {
                    $address = trim((string) $customer->address);
                }
                if (in_array($address, ['', 'Pickup', 'Pickup at Store', 'Picked up at the counter'], true)) {
                    throw ValidationException::withMessages(['fulfillment_method' => 'There is no saved delivery address. Update your profile or choose Pickup.']);
                }
            }

            $order = RentalRequest::create($quote + [
                'customer_id' => $customer->id,
                'source_rental_id' => $source->id,
                'assigned_tank_id' => $tank->tank_id,
                'tank_type' => $tank->tank_type,
                'tank_size' => $source->rentalRequest->tank_size,
                'quantity' => 1,
                'request_type' => $data['request_type'],
                'start_date' => $rental ? $data['start_date'] : null,
                'end_date' => $rental ? $data['end_date'] : null,
                'fulfillment_method' => $data['fulfillment_method'],
                'address' => $address,
                'pickup_address' => $delivery ? null : 'Pickup at Store',
                'recipient_name' => trim($data['recipient_name']),
                'contact_number' => $data['contact_number'],
                'purpose' => trim($data['purpose']),
                'status' => 'pending',
                'priority' => 'normal',
                'payment_type' => 'full',
                'payment_method' => $data['payment_method'],
                'amount_paid' => $quote['estimated_total'],
                'cash_amount' => $data['payment_method'] === 'cash' ? ($data['cash_amount'] ?? null) : null,
                'reference_number' => $data['payment_method'] === 'gcash' ? $data['reference_number'] : null,
                'payment_receipt' => $data['payment_method'] === 'gcash' && $request->hasFile('payment_receipt')
                    ? StoredImage::store($request->file('payment_receipt')) : null,
                'terms_accepted_at' => now(),
                'tracking_number' => 'MV-'.Str::upper(Str::random(10)),
            ]);
            $order->tanks()->attach($tank->id);
            Activity::create([
                'user_id' => $request->user()->id, 'customer_id' => $customer->id,
                'rental_request_id' => $order->id, 'action' => $data['request_type'].'_request',
                'description' => "{$customer->name} requested {$data['request_type']} for {$tank->tank_id} on active rental {$source->id}.",
                'type' => 'info',
            ]);
        });

        return redirect()->route('user.refills.index')->with('success', 'Your request was submitted successfully.');
    }
}
