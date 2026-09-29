<?php

namespace App\Http\Controllers;

use App\Models\Tank;
use App\Models\Sale;
use App\Models\Activity;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;
use Illuminate\Support\Facades\DB;
use App\Rules\PhilippineMobileNumber;
use App\Rules\UnusedGcashReference;

class CashierController extends Controller
{
    /**
     * Display the cashier POS interface.
     */
    public function index()
    {
        $tanks = app(\App\Services\TankInventory::class)->stockLines(onlyInStock: true);
        
        // Check if shift is active
        $shiftActive = session('shift_active', false);
        $shiftStartTime = session('shift_start_time');
        
        return Inertia::render('cashier/index', [
            'tanks' => $tanks,
            'shiftActive' => $shiftActive,
            'shiftStartTime' => $shiftStartTime,
            'auth' => [
                'user' => auth()->user()
            ]
        ]);
    }
    
    /**
     * Process a sale transaction.
     */
    public function processSale(Request $request)
    {
        \Log::info('=== processSale called ===');
        \Log::info('Request data: ' . json_encode($request->all()));
        
        $request->validate([
            'customer_name' => 'required|string|max:255',
            'payment_method' => 'required|in:cash,gcash',
            'payment_type' => 'required|in:partial,full',
            'amount_paid' => 'required|numeric|min:0',
            'cash_amount' => 'required_if:payment_method,cash|nullable|numeric|min:0',
            'gcash_reference' => [
                'required_if:payment_method,gcash', 'nullable', 'string', 'max:255',
                new UnusedGcashReference(),
            ],
            'customer_phone' => ['nullable', 'string', new PhilippineMobileNumber()],
            'items' => 'required|array',
            // One line per tank *type* now: the till still sells a quantity
            // of a type, and picking a specific cylinder at the counter is
            // Phase 2. The field keeps its old name so the page is unchanged.
            'items.*.tank_id' => 'required|exists:tank_types,id',
            'items.*.quantity' => 'required|integer|min:1',
        ]);

        \Log::info('Validation passed');

        try {
            DB::beginTransaction();

            \Log::info('Database transaction started');

            // Recompute the total server-side from actual tank prices rather
            // than trusting the client-calculated total.
            $subtotal = 0;

            // Take specific cylinders off the shelf. The till has always taken
            // stock off for good; that is kept as it was, only now it marks
            // real cylinders rather than lowering a number. InsufficientTanks
            // is caught below and rolls the whole sale back.
            $inventory = app(\App\Services\TankInventory::class);

            foreach ($request->items as $item) {
                $type = \App\Models\TankType::findOrFail($item['tank_id']);
                $taken = $inventory->takeOut($type->name, (int) $item['quantity']);

                $subtotal += (float) $type->rental_rate * (int) $item['quantity'];
                \Log::info("Took out {$taken->pluck('tank_id')->implode(', ')} at the till");
            }

            $totalAmount = round($subtotal * 1.12, 2); // 12% tax, matching the POS display

            $amountPaid = (float) $request->amount_paid;
            if ($amountPaid > $totalAmount) {
                throw new \Exception("Amount paid (₱" . number_format($amountPaid, 2) . ") cannot exceed the total (₱" . number_format($totalAmount, 2) . ").");
            }

            $outstandingBalance = max($totalAmount - $amountPaid, 0);
            $paymentStatus = $amountPaid <= 0 ? 'unpaid' : ($outstandingBalance <= 0 ? 'fully_paid' : 'partially_paid');
            $cashAmount = $request->payment_method === 'cash' ? (float) $request->cash_amount : null;
            $changeAmount = $cashAmount !== null ? max($cashAmount - $amountPaid, 0) : null;

            // Create sale record
            \Log::info('Creating sale record');
            $userId = auth()->id();
            \Log::info("User ID: {$userId}");

            $trackingNumber = 'MV-' . strtoupper(substr(str_shuffle('ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'), 0, 8));

            $saleData = [
                'customer_name' => $request->customer_name,
                'payment_method' => $request->payment_method,
                'payment_type' => $request->payment_type,
                'total_amount' => $totalAmount,
                'amount_paid' => $amountPaid,
                'cash_amount' => $cashAmount,
                'change_amount' => $changeAmount,
                'payment_status' => $paymentStatus,
                'items' => $request->items,
                'status' => 'completed',
                'user_id' => $userId,
                'tracking_number' => $trackingNumber,
            ];

            // Add GCash verification details if payment method is GCash
            if ($request->payment_method === 'gcash') {
                $saleData['gcash_reference'] = $request->gcash_reference;
                $saleData['customer_phone'] = $request->customer_phone;
                $saleData['payment_time'] = $request->payment_time;
                \Log::info('GCash verification details added');
            }

            $sale = Sale::create($saleData);
            
            \Log::info("Sale created with ID: {$sale->id}");
            
            DB::commit();
            
            \Log::info('Transaction committed');
            
            return redirect()->back()->with('success', "Sale #{$sale->id} processed successfully! Tracking: {$trackingNumber}");
            
        } catch (\Exception $e) {
            DB::rollback();
            \Log::error('Sale processing error: ' . $e->getMessage());
            return redirect()->back()->with('error', 'Error processing sale: ' . $e->getMessage());
        }
    }
    
    /**
     * Start shift for the cashier.
     */
    public function startShift(Request $request)
    {
        try {
            // Store shift start time in session
            $request->session()->put('shift_start_time', now()->setTimezone('Asia/Manila')->format('Y-m-d H:i:s'));
            $request->session()->put('shift_active', true);
            
            // Log shift start activity
            Activity::create([
                'user_id' => auth()->id(),
                'action' => 'shift_start',
                'description' => "Cashier " . auth()->user()->name . " started their shift",
                'ip_address' => $request->ip(),
                'user_agent' => $request->userAgent(),
            ]);
            
            return redirect()->back()->with('success', 'Shift started successfully!');
            
        } catch (\Exception $e) {
            return redirect()->back()->with('error', 'Error starting shift: ' . $e->getMessage());
        }
    }

    /**
     * End shift and generate daily transaction report.
     */
    public function endShift(Request $request)
    {
        try {
            $userId = auth()->id();
            $today = now()->format('Y-m-d');
            
            // Get all sales for the current cashier today
            $sales = Sale::where('user_id', $userId)
                ->whereDate('created_at', $today)
                ->with('user')
                ->orderBy('created_at', 'desc')
                ->get();
            
            // Calculate summary statistics
            $totalSales = $sales->count();
            $totalRevenue = $sales->sum('total_amount');
            $cashSales = $sales->where('payment_method', 'cash')->sum('total_amount');
            $gcashSales = $sales->where('payment_method', 'gcash')->sum('total_amount');
            $cardSales = $sales->where('payment_method', 'card')->sum('total_amount');
            
            // Get unique customers
            $uniqueCustomers = $sales->pluck('customer_name')->unique()->count();
            
            // Get shift start time from session
            $shiftStartTime = session('shift_start_time', now()->setTimezone('Asia/Manila')->format('Y-m-d H:i:s'));
            
            // Prepare report data
            $reportData = [
                'cashier_name' => auth()->user()->name,
                'shift_date' => $today,
                'shift_start_time' => $shiftStartTime,
                'shift_end_time' => now()->setTimezone('Asia/Manila')->format('Y-m-d H:i:s'),
                'total_sales' => $totalSales,
                'total_revenue' => $totalRevenue,
                'cash_sales' => $cashSales,
                'gcash_sales' => $gcashSales,
                'card_sales' => $cardSales,
                'unique_customers' => $uniqueCustomers,
                'sales' => $sales,
            ];
            
            // Clear shift state
            $request->session()->forget('shift_start_time');
            $request->session()->forget('shift_active');
            
            // Log shift end activity
            Activity::create([
                'user_id' => auth()->id(),
                'action' => 'shift_end',
                'description' => "Cashier " . auth()->user()->name . " ended their shift",
                'ip_address' => $request->ip(),
                'user_agent' => $request->userAgent(),
            ]);
            
            // Return Inertia response with report data as props
            return Inertia::render('cashier/index', [
                'tanks' => app(\App\Services\TankInventory::class)->stockLines(onlyInStock: true),
                'endShiftReport' => $reportData,
                'shiftActive' => false,
                'auth' => [
                    'user' => auth()->user()
                ]
            ]);
            
        } catch (\Exception $e) {
            return redirect()->back()->with('error', 'Error generating end shift report: ' . $e->getMessage());
        }
    }
}
