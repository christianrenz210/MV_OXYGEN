<!DOCTYPE html>
{{-- Admin → Security switches: shown to visitors from outside the Philippines, or on a VPN / server IP. Self-contained on purpose. --}}
@php($vpn = ($reason ?? '') === 'vpn')
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="robots" content="noindex">
    <title>{{ $vpn ? 'Turn off your VPN' : 'Not available in your country' }} - {{ config('app.name', 'MV Oxygen') }}</title>
    <style>
        body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 16px;
               font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif; background: #f3f4f6; color: #1f2937; }
        .card { max-width: 26rem; background: #fff; border-radius: 12px; padding: 28px; box-shadow: 0 10px 30px rgba(0,0,0,.12); text-align: center; }
        h1 { margin: 12px 0 8px; font-size: 1.25rem; }
        p { margin: 0 0 10px; font-size: .9rem; line-height: 1.5; color: #4b5563; }
        .icon { width: 48px; height: 48px; margin: 0 auto; border-radius: 9999px; background: #fef3c7; color: #b45309; display: flex; align-items: center; justify-content: center; }
        a.button { display: inline-block; margin-top: 8px; padding: 9px 18px; border-radius: 8px; background: #2563eb; color: #fff; text-decoration: none; font-weight: 600; font-size: .9rem; }
    </style>
</head>
<body>
    <div class="card">
        <div class="icon" aria-hidden="true">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M2 12h20"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>
        </div>
        @if ($vpn)
            <h1>Please turn off your VPN or proxy</h1>
            <p>MV Oxygen Trading can't be opened through a VPN, proxy or server connection. Turn it off and reload this page.</p>
            <a class="button" href="{{ url()->current() }}">Reload</a>
        @else
            <h1>Only available in the Philippines</h1>
            <p>MV Oxygen Trading is only available in the Philippines. If you are in the Philippines and see this, turn off any VPN and reload the page.</p>
            <a class="button" href="{{ url()->current() }}">Reload</a>
        @endif
    </div>
</body>
</html>
