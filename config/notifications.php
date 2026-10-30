<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Notification Emails
    |--------------------------------------------------------------------------
    |
    | Every notification stays in the bell. The important ones below also go
    | to the person's email, so customers, admins, riders and suppliers hear
    | of them even when the system is not open. Titles are matched exactly.
    |
    | "Rental Approved" is not listed: approval already sends its own email
    | (RentalApprovedMail). Sign-in alerts are not listed either: the login
    | code email already tells the owner.
    |
    */

    'email' => (bool) env('NOTIFICATION_EMAILS', true),

    'email_titles' => [
        // Customers
        'Payment Confirmed',
        'Payment Rejected — Request Cancelled',
        'Request Declined',
        'Out for Delivery',
        'Rider On the Way',
        'Delivery Complete',
        'Picked Up',
        'Return Pickup Scheduled',
        'Delivery Rescheduled',
        'Return pickup Rescheduled',
        'Rental Returned',
        'Payment Received',

        // Riders
        'New Delivery Assigned',
        'New Return Pickup Assigned',

        // Admins
        'New Rental Request',
        'Delivery Failed',
        'Return pickup Failed',
        'Return Picked Up',
        'Purchase Order Shipped',
        'Staff Document Uploaded',

        // Suppliers
        'New Purchase Order',
        'Purchase Order Cancelled',
    ],

];
