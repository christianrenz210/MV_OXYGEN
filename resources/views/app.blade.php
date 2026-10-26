<!DOCTYPE html>
<html lang="{{ str_replace('_', '-', app()->getLocale()) }}">
    <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <meta name="csrf-token" content="{{ csrf_token() }}">
        <meta name="recaptcha-site-key" content="{{ config('services.recaptcha.site_key') }}">

        <title inertia>{{ config('app.name', 'Laravel') }}</title>

        <link rel="icon" type="image/png" href="/images/mv-oxygen-logo.png">

        {{-- Progressive Web App: installable, opens offline for already-visited pages. --}}
        <link rel="manifest" href="/manifest.webmanifest">
        <meta name="theme-color" content="#4f46e5">
        <meta name="mobile-web-app-capable" content="yes">
        <meta name="apple-mobile-web-app-capable" content="yes">
        <meta name="apple-mobile-web-app-title" content="MV Oxygen">
        <link rel="apple-touch-icon" href="/icons/icon-192.png">

        <link rel="preconnect" href="https://fonts.bunny.net">
        {{-- Plus Jakarta Sans for the interface, JetBrains Mono for tank and rental IDs (the redesign). --}}
        <link href="https://fonts.bunny.net/css?family=plus-jakarta-sans:400,500,600,700,800|jetbrains-mono:500,600" rel="stylesheet" />
        <!-- Handwritten face, used only for the hero tagline. -->
        <link href="https://fonts.bunny.net/css?family=caveat:600" rel="stylesheet" />
        
        {{-- The route list is an inline script: it carries this page's CSP nonce. --}}
        @routes(null, \Illuminate\Support\Facades\Vite::cspNonce())
        @viteReactRefresh
        @vite(['resources/js/app.tsx', "resources/js/pages/{$page['component']}.tsx"])
        @inertiaHead
    </head>
    <body class="font-sans antialiased">
        @inertia
    </body>
</html>
