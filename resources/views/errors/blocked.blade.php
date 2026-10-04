<!DOCTYPE html>
{{-- Shown to a blocked device, IP address or range (Admin → Security). Self-contained on purpose. --}}
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="robots" content="noindex">
    <title>Access blocked - {{ config('app.name', 'MV Oxygen') }}</title>
    <style>
        body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 16px;
               font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif; background: #f3f4f6; color: #1f2937; }
        .card { max-width: 26rem; background: #fff; border-radius: 12px; padding: 28px; box-shadow: 0 10px 30px rgba(0,0,0,.12); text-align: center; }
        h1 { margin: 12px 0 8px; font-size: 1.25rem; }
        p { margin: 0; font-size: .9rem; line-height: 1.5; color: #4b5563; }
        .icon { width: 48px; height: 48px; margin: 0 auto; border-radius: 9999px; background: #fee2e2; color: #b91c1c; display: flex; align-items: center; justify-content: center; }
    </style>
</head>
<body>
    <div class="card">
        <div class="icon" aria-hidden="true">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="10"/><path d="m4.9 4.9 14.2 14.2"/></svg>
        </div>
        <h1>Access blocked</h1>
        <p>Access to MV Oxygen Trading from this device or network has been blocked. If you think this is a mistake, please contact the store.</p>
    </div>
</body>
</html>
