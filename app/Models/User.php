<?php

namespace App\Models;

// use Illuminate\Contracts\Auth\MustVerifyEmail;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;

class User extends Authenticatable
{
    /** @use HasFactory<\Database\Factories\UserFactory> */
    use HasFactory, Notifiable;

    /**
     * The primary key associated with the table.
     *
     * @var string
     */
    protected $primaryKey = 'id';

    /**
     * The attributes that are mass assignable.
     *
     * @var list<string>
     */
    protected $fillable = [
        // `name` stays the assembled full name; customers are matched to users
        // by that string, so it must always be present.
        'name',
        'first_name',
        'middle_name',
        'last_name',
        'suffix',
        'email',
        'password',
        'phone',
        'role',
        'profile_image',
        'avatar',
        'status',
        'is_active',
        'customer_id',
    ];

    /**
     * The attributes that should be hidden for serialization.
     *
     * @var list<string>
     */
    protected $hidden = [
        'password',
        'remember_token',
        'google_id',
    ];

    /**
     * Two-factor login starts ON, as the column does, so a user built in
     * memory before it is reloaded agrees with the database.
     */
    protected $attributes = [
        'two_factor_enabled' => true,
    ];

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'password_change_required_at' => 'datetime',
            'two_factor_enabled' => 'boolean',
            // Deliberately excluded from fillable: only console provisioning
            // can grant the test account's OTP exemption.
            'is_test_account' => 'boolean',
        ];
    }

    /**
     * Check if user is an admin
     */
    public function isAdmin(): bool
    {
        // Check if user has admin role
        if (isset($this->role) && $this->role === 'admin') {
            return true;
        }
        
        // You can modify this logic based on your admin determination
        // For now, let's assume admins have email addresses with specific domains or specific emails
        $adminEmails = [
            'admin@example.com',
            'admin@mvoxygen.com',
            'superadmin@mvoxygen.com',
            // Add more admin emails as needed
        ];
        
        return in_array($this->email, $adminEmails) || 
               str_ends_with($this->email, '@admin.mvoxygen.com');
    }

    /**
     * Whether this account operates the business side of the system.
     *
     * Admins and cashiers both work the counter and the rentals queue.
     * Customers, riders and suppliers do not: a rider carries tanks, a
     * supplier fills them, neither decides whether a request stands.
     *
     * This exists because the project has no role middleware — every route
     * sits in one flat auth group — so endpoints that should be staff-only
     * have to check for themselves.
     */
    public function isStaff(): bool
    {
        return $this->isAdmin() || $this->role === 'cashier';
    }

    /**
     * Get the notifications for the user.
     */
    /** A cashier's or rider's employment details (Admin → Staff). */
    public function staffProfile(): HasOne
    {
        return $this->hasOne(StaffProfile::class);
    }

    /** A cashier's or rider's pre-employment documents on file. */
    public function staffRequirements(): HasMany
    {
        return $this->hasMany(StaffRequirement::class);
    }

    public function notifications(): HasMany
    {
        return $this->hasMany(Notification::class)->orderBy('created_at', 'desc');
    }

    /**
     * Get the supplier profile for the user.
     */
    public function supplier()
    {
        return $this->hasOne(Supplier::class, 'user_id');
    }

    /**
     * Get the customer profile for the user.
     */
    public function customer()
    {
        return $this->belongsTo(Customer::class, 'customer_id');
    }

    /**
     * Get the unread notifications for the user.
     */
    public function unreadNotifications(): HasMany
    {
        return $this->hasMany(Notification::class)->where('read', false)->orderBy('created_at', 'desc');
    }

    /**
     * Get the count of unread notifications.
     */
    public function getUnreadNotificationsCount(): int
    {
        return $this->unreadNotifications()->count();
    }

    /**
     * Get appropriate dashboard route for the user
     */
    public function getDashboardRoute(): string
    {
        // Admin users go to admin dashboard
        if ($this->isAdmin()) {
            return 'dashboard';
        }
        
        // Vendor/Supplier users go to supplier dashboard
        if ($this->role === 'vendor' || $this->role === 'supplier') {
            return 'supplier.dashboard';
        }
        
        // Cashier users go directly to cashier page
        if ($this->role === 'cashier') {
            return 'cashier.index';
        }
        
        // Delivery riders go to the rider dashboard
        if ($this->role === 'rider') {
            return 'rider.dashboard';
        }
        
        // Customer users go to user dashboard
        return 'user.dashboard';
    }

    /**
     * A customer account: the roles that shop on the customer pages. Spelled
     * out rather than "whatever is not staff", so an unexpected role is never
     * treated as a customer (Continue with Google is for customers only).
     */
    public function isCustomer(): bool
    {
        return in_array($this->role, ['user', 'customer'], true);
    }

    /**
     * Check if user is a delivery rider.
     */
    public function isRider(): bool
    {
        return $this->role === 'rider';
    }

    /**
     * Scope to delivery riders.
     */
    public function scopeRiders($query)
    {
        return $query->where('role', 'rider');
    }
}
