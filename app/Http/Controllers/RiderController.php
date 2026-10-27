<?php

namespace App\Http\Controllers;

use App\Models\StoredImage;
use App\Models\DeliveryTask;
use App\Models\RentalRequest;
use App\Models\User;
use App\Services\DeliveryDispatch;
use App\Services\DispatchRefused;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Section K — the rider's side: today's assigned deliveries and return
 * pickups, every open task, and the history of finished and failed trips.
 * A rider only ever sees and acts on tasks assigned to them.
 */
class RiderController extends Controller
{
    public function __construct(private DeliveryDispatch $dispatch, private \App\Services\TravelEstimate $travel)
    {
    }

    public function index(Request $request): Response
    {
        $rider = $this->rider();
        $today = DeliveryDispatch::today();
        [$dayStart, $dayEnd] = $this->dayBounds($today);

        $mine = fn (): Builder => DeliveryTask::forRider($rider);

        $todayTasks = $mine()->open()->whereDate('scheduled_date', '<=', $today->toDateString())
            ->with($this->with())
            ->orderByRaw("CASE status WHEN 'in_progress' THEN 0 ELSE 1 END")
            ->orderBy('scheduled_date')->orderBy('id')
            ->get();

        $stops = $todayTasks->values()->map(fn (DeliveryTask $t, int $i) => $this->present($t, $today) + ['sequence' => $i + 1]);

        return Inertia::render('rider/dashboard', [
            'rider' => ['id' => $rider->id, 'name' => $rider->name, 'first_name' => $rider->first_name ?: strtok((string) $rider->name, ' ')],
            'today' => $today->toDateString(),
            'kpis' => [
                'pending' => $mine()->where('status', DeliveryTask::STATUS_ASSIGNED)->count(),
                'in_progress' => $mine()->where('status', DeliveryTask::STATUS_IN_PROGRESS)->count(),
                'due_today' => $todayTasks->count(),
                'overdue' => $todayTasks->filter(fn (DeliveryTask $t) => $t->scheduled_date->toDateString() < $today->toDateString())->count(),
                'completed_today' => $mine()->where('status', DeliveryTask::STATUS_COMPLETED)->whereBetween('completed_at', [$dayStart, $dayEnd])->count(),
                'failed' => $this->needsReschedule($rider)->count(),
                'upcoming' => $mine()->open()->whereDate('scheduled_date', '>', $today->toDateString())->count(),
            ],
            'tasks' => $stops,
            'history' => $this->closed($rider)->limit(5)->get()->map(fn ($t) => $this->present($t, $today)),
            'failReasons' => DeliveryTask::FAIL_REASONS,
            'selectedTaskId' => $request->integer('task') ?: null,
        ]);
    }

    /** Every open task — the "Assigned Tasks", "Deliveries" and "Return Pickups" menu items. */
    public function tasks(Request $request): Response
    {
        $rider = $this->rider();
        $today = DeliveryDispatch::today();
        $type = in_array($request->query('type'), [DeliveryTask::TYPE_DELIVERY, DeliveryTask::TYPE_PICKUP], true) ? $request->query('type') : 'all';
        $when = in_array($request->query('when'), ['today', 'delivered'], true) ? $request->query('when') : 'all';

        // "Delivered": the trips already done, newest first. Otherwise the open ones.
        $open = fn (): Builder => $when === 'delivered'
            ? DeliveryTask::forRider($rider)->where('status', DeliveryTask::STATUS_COMPLETED)
            : DeliveryTask::forRider($rider)->open()
                ->when($when === 'today', fn ($q) => $q->whereDate('scheduled_date', '<=', $today->toDateString()));

        $tasks = $open()->when($type !== 'all', fn ($q) => $q->where('type', $type))
            ->with($this->with())
            ->when($when === 'delivered',
                fn ($q) => $q->orderByDesc('completed_at')->limit(50),
                fn ($q) => $q->orderBy('scheduled_date')->orderByRaw("CASE status WHEN 'in_progress' THEN 0 ELSE 1 END")->orderBy('id'))
            ->get()
            ->map(fn ($t) => $this->present($t, $today));

        return Inertia::render('rider/tasks', [
            'tasks' => $tasks,
            'type' => $type,
            'when' => $when,
            'counts' => [
                'all' => $open()->count(),
                'delivery' => $open()->where('type', DeliveryTask::TYPE_DELIVERY)->count(),
                'pickup' => $open()->where('type', DeliveryTask::TYPE_PICKUP)->count(),
            ],
            'today' => $today->toDateString(),
            'failReasons' => DeliveryTask::FAIL_REASONS,
            'selectedTaskId' => $request->integer('task') ?: null,
        ]);
    }

    /** Delivery History: finished and failed trips, newest first. */
    public function history(): Response
    {
        $rider = $this->rider();
        $today = DeliveryDispatch::today();

        return Inertia::render('rider/history', [
            'history' => $this->closed($rider)->paginate(20)->withQueryString()->through(fn ($t) => $this->present($t, $today)),
            'totals' => [
                'completed' => DeliveryTask::forRider($rider)->where('status', DeliveryTask::STATUS_COMPLETED)->count(),
                'failed' => DeliveryTask::forRider($rider)->where('status', DeliveryTask::STATUS_FAILED)->count(),
            ],
        ]);
    }

    public function start(DeliveryTask $task)
    {
        return $this->attempt(fn () => $this->dispatch->start($task, $this->rider()),
            $task->isDelivery() ? 'Delivery started. The customer has been notified.' : 'Pickup started. The customer has been notified.');
    }

    public function complete(Request $request, DeliveryTask $task)
    {
        $proof = $this->proof($request, $task);

        return $this->attempt(fn () => $this->dispatch->complete($task, $this->rider(), $proof),
            $task->isDelivery() ? 'Marked as delivered with proof of delivery.' : 'Marked as picked up. The admin will confirm the tanks are received.');
    }

    public function fail(Request $request, DeliveryTask $task)
    {
        $data = $request->validate([
            'reason' => 'required|in:' . implode(',', DeliveryTask::FAIL_REASONS),
            'note' => 'nullable|string|max:1000|required_if:reason,Other',
        ]);

        return $this->attempt(fn () => $this->dispatch->fail($task, $this->rider(), $data['reason'], $data['note'] ?? null),
            'Marked as failed. The admin has been told to reschedule it.');
    }

    /** Older link: start the delivery of a request given to this rider before tasks existed. */
    public function startDelivery(RentalRequest $rentalRequest)
    {
        $task = $this->legacyTask($rentalRequest);
        if ($task->status === DeliveryTask::STATUS_IN_PROGRESS) {
            return redirect()->back()->with('success', 'Delivery already started.');
        }

        return $this->start($task);
    }

    /** Older link: deliver a request given to this rider before tasks existed. */
    public function deliver(Request $request, RentalRequest $rentalRequest)
    {
        $task = $this->legacyTask($rentalRequest);
        if ($task->status === DeliveryTask::STATUS_ASSIGNED) {
            $this->dispatch->start($task, $this->rider());
            $task->refresh();
        }

        return $this->complete($request, $task);
    }

    private function legacyTask(RentalRequest $rentalRequest): DeliveryTask
    {
        $rider = $this->rider();
        abort_unless($rentalRequest->rider_id === $rider->id, 403, 'This order is not assigned to you.');

        $task = $this->dispatch->ensureDeliveryTask($rentalRequest);
        abort_unless($task, 422, 'This order cannot be delivered.');

        return $task;
    }

    private function proof(Request $request, DeliveryTask $task): array
    {
        $data = $request->validate([
            'pod_signed_by' => 'required|string|max:255',
            'pod_notes' => 'nullable|string|max:2000',
            'pod_photo' => 'nullable|image|mimes:jpeg,png,jpg,gif,webp|max:10240',
        ]);

        // In the database: the public disk is read-only on Vercel, so the
        // photo was never saved there.
        if ($request->hasFile('pod_photo')) {
            $data['pod_photo'] = StoredImage::store($request->file('pod_photo'));
        }

        return $data;
    }

    private function attempt(callable $action, string $success)
    {
        try {
            $action();
        } catch (DispatchRefused $e) {
            return redirect()->back()->with('error', $e->getMessage());
        }

        return redirect()->back()->with('success', $success);
    }

    private function rider(): User
    {
        $rider = auth()->user();
        abort_unless($rider && $rider->isRider(), 403, 'Only delivery riders can open the rider pages.');

        return $rider;
    }

    private function with(): array
    {
        return ['rentalRequest.customer:id,name,contact_number,address', 'rentalRequest.tanks:id,tank_id,tank_type'];
    }

    /** Finished or failed trips, newest first. */
    private function closed(User $rider): Builder
    {
        return DeliveryTask::forRider($rider)
            ->whereIn('status', [DeliveryTask::STATUS_COMPLETED, DeliveryTask::STATUS_FAILED])
            ->with($this->with())
            ->orderByRaw('COALESCE(completed_at, failed_at) DESC')
            ->orderByDesc('id');
    }

    /** A failed task with no later attempt for the same rental and trip. */
    private function needsReschedule(User $rider): Builder
    {
        return DeliveryTask::forRider($rider)->where('status', DeliveryTask::STATUS_FAILED)
            ->whereNotExists(fn ($q) => $q->selectRaw('1')->from('delivery_tasks as later')
                ->whereColumn('later.rental_request_id', 'delivery_tasks.rental_request_id')
                ->whereColumn('later.type', 'delivery_tasks.type')
                ->whereColumn('later.id', '>', 'delivery_tasks.id'));
    }

    /** The UTC instants that bound "today" in Manila. */
    private function dayBounds(CarbonImmutable $today): array
    {
        return [$today->utc(), $today->addDay()->utc()];
    }

    private function present(DeliveryTask $task, CarbonImmutable $today): array
    {
        $r = $task->rentalRequest;
        $manila = fn ($t) => $t ? CarbonImmutable::parse($t)->setTimezone('Asia/Manila')->format('M j, Y g:i A') : null;
        // The drive from the store, beside the date, with the arrival time once on
        // the way. Worked out first: it may place the address on the map.
        $eta = $task->isDelivery() && $task->isOpen()
            ? $this->travel->for($r, $task->status === 'in_progress' ? $task->started_at : null)
            : null;

        return [
            'id' => $task->id,
            'code' => $task->code,
            'type' => $task->type,
            'status' => $task->status,
            'scheduled_date' => $task->scheduled_date->toDateString(),
            'scheduled_label' => $task->scheduled_date->format('M j, Y'),
            'overdue' => $task->isOpen() && $task->scheduled_date->toDateString() < $today->toDateString(),
            'rental_no' => 'RNT-' . str_pad((string) $r->id, 4, '0', STR_PAD_LEFT),
            'tracking_number' => $r->tracking_number,
            'recipient' => $r->recipient_name ?: $r->customer?->name,
            'customer_name' => $r->customer?->name,
            'contact' => $r->contact_number ?: $r->customer?->contact_number,
            'address' => $r->delivery_address ?: $r->address ?: $r->customer?->address,
            'tank_type' => $r->tank_type,
            'quantity' => (int) $r->quantity,
            'tank_ids' => $r->tanks->pluck('tank_id')->filter()->values(),
            'notes' => $r->admin_notes,
            'lat' => $r->delivery_lat !== null ? (float) $r->delivery_lat : null,
            'lng' => $r->delivery_lng !== null ? (float) $r->delivery_lng : null,
            'started_at' => $manila($task->started_at),
            'completed_at' => $manila($task->completed_at),
            'failed_at' => $manila($task->failed_at),
            'failed_reason' => $task->failed_reason,
            'failed_note' => $task->failed_note,
            'pod_signed_by' => $task->pod_signed_by,
            'pod_notes' => $task->pod_notes,
            'pod_photo_url' => $task->pod_photo ? '/storage/' . ltrim($task->pod_photo, '/') : null,
            // A delivery: what to collect from the customer. A return pickup collects nothing.
            'collection' => $task->isDelivery() ? $r->collection() : null,
            'eta' => $eta,
        ];
    }
}
