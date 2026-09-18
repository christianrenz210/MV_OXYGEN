<?php

namespace App\Http\Controllers;

use App\Models\Supplier;
use App\Rules\PhilippineMobileNumber;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\DB;

class SupplierController extends Controller
{
    /**
     * Display a listing of suppliers.
     */
    public function index(): Response
    {
        $suppliers = Supplier::orderBy('created_at', 'desc')->get();

        return Inertia::render('suppliers/index', [
            'suppliers' => $suppliers,
            'auth' => [
                'user' => auth()->user()
            ]
        ]);
    }

    /**
     * Show the form for creating a new supplier.
     */
    public function create(): Response
    {
        return Inertia::render('suppliers/create', [
            'auth' => [
                'user' => auth()->user()
            ]
        ]);
    }

    /**
     * Store a newly created supplier in storage.
     */
    public function store(Request $request)
    {
        // The forms post '' for untouched optional fields, and 'nullable' only
        // skips real nulls — so blank them out before the rules run.
        foreach (['gcash_name', 'gcash_number', 'gcash_qr'] as $optional) {
            if ($request->input($optional) === '') {
                $request->merge([$optional => null]);
            }
        }

        // Validate the request data
        $validated = $request->validate([
            'name' => 'required|string|max:255',
            'plant_name' => 'nullable|string|max:255',
            'address' => 'required|string|max:255',
            'contact_person' => 'required|string|max:255',
            'contact_number' => ['required', 'string', 'max:20', new PhilippineMobileNumber()],
            'gcash_name' => 'nullable|string|max:255',
            'gcash_number' => ['nullable', 'string', 'max:20', new PhilippineMobileNumber()],
            // The QR is a data URI, not a path; cap it so a huge image cannot be stored.
            'gcash_qr' => 'nullable|string|max:600000',
            'email' => 'required|email|unique:users,email',
            'password' => 'required|string|min:8|confirmed',
            'notes' => 'nullable|string',
            'is_active' => 'boolean',
        ], [
            'email.required' => 'Email address is required.',
            'email.email' => 'Please enter a valid email address.',
            'email.unique' => 'This email address is already registered.',
            'password.required' => 'Password is required.',
            'password.min' => 'Password must be at least 8 characters.',
            'password.confirmed' => 'Password confirmation does not match.',
        ]);

        try {
            DB::transaction(function () use ($validated) {
                $user = \App\Models\User::create([
                    'name' => $validated['name'],
                    'email' => $validated['email'],
                    'password' => Hash::make($validated['password']),
                    'role' => 'supplier',
                    'status' => 'active',
                    'email_verified_at' => now(),
                ]);

                Supplier::create([
                    'user_id' => $user->id,
                    'name' => $validated['name'],
                    'plant_name' => $validated['plant_name'] ?? null,
                    'address' => $validated['address'],
                    'contact_person' => $validated['contact_person'],
                    'contact_number' => $validated['contact_number'],
                    'gcash_name' => $validated['gcash_name'] ?? null,
                    'gcash_number' => $validated['gcash_number'] ?? null,
                    'gcash_qr' => $validated['gcash_qr'] ?? null,
                    'email' => $validated['email'],
                    'notes' => $validated['notes'] ?? null,
                    'is_active' => $validated['is_active'] ?? true,
                ]);
            });

            return redirect()->route('suppliers.index')->with('success', 'Supplier added successfully!');
        } catch (\Exception $e) {
            return redirect()->back()
                ->withInput()
                ->withErrors(['error' => 'Failed to create supplier. Please try again.']);
        }
    }

    /**
     * Show the form for editing the specified supplier.
     */
    public function edit(Supplier $supplier): Response
    {
        return Inertia::render('suppliers/edit', [
            'supplier' => $supplier,
            'auth' => [
                'user' => auth()->user()
            ]
        ]);
    }

    /**
     * Update the specified supplier in storage.
     */
    public function update(Request $request, Supplier $supplier)
    {
        // The forms post '' for untouched optional fields, and 'nullable' only
        // skips real nulls — so blank them out before the rules run.
        foreach (['gcash_name', 'gcash_number', 'gcash_qr'] as $optional) {
            if ($request->input($optional) === '') {
                $request->merge([$optional => null]);
            }
        }

        $request->validate([
            'name' => 'required|string|max:255',
            'plant_name' => 'nullable|string|max:255',
            'address' => 'required|string|max:255',
            'contact_person' => 'required|string|max:255',
            'contact_number' => ['required', 'string', 'max:20', new PhilippineMobileNumber()],
            'gcash_name' => 'nullable|string|max:255',
            'gcash_number' => ['nullable', 'string', 'max:20', new PhilippineMobileNumber()],
            // The QR is a data URI, not a path; cap it so a huge image cannot be stored.
            'gcash_qr' => 'nullable|string|max:600000',
            'email' => 'nullable|email|max:255',
            'notes' => 'nullable|string',
            'is_active' => 'boolean',
        ]);

        $supplier->update($request->all());

        return redirect()->route('suppliers.index')->with('success', 'Supplier updated successfully.');
    }

    /**
     * Remove the specified supplier from storage.
     */
    public function destroy(Supplier $supplier)
    {
        $supplier->delete();

        return redirect()->route('suppliers.index')->with('success', 'Supplier deleted successfully.');
    }
}
