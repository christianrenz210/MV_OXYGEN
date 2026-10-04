<!DOCTYPE html>
{{-- The database was too busy to answer (out of connections or timed out). Built without the database; reloads itself. --}}
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="robots" content="noindex">
    <meta http-equiv="refresh" content="{{ $retryAfter ?? 10 }}">
    <title>A bit busy - {{ config('app.name', 'MV Oxygen') }}</title>
    <style>
        body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 16px;
               font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif; background: #f3f4f6; color: #1f2937; }
        .card { max-width: 26rem; background: #fff; border-radius: 12px; padding: 28px; box-shadow: 0 10px 30px rgba(0,0,0,.12); text-align: center; }
        h1 { margin: 12px 0 8px; font-size: 1.25rem; }
        p { margin: 0 0 10px; font-size: .9rem; line-height: 1.5; color: #4b5563; }
        .spinner { width: 40px; height: 40px; margin: 0 auto; border-radius: 9999px; border: 4px solid #dbeafe; border-top-color: #2563eb; animation: spin 1s linear infinite; }
        @keyframes spin { to { transform: rotate(360deg); } }
        a { color: #2563eb; font-weight: 600; text-decoration: none; }
    </style>
</head>
<body>
    <div class="card">
        <div class="spinner" aria-hidden="true"></div>
        <h1>We're a bit busy right now</h1>
        <p>Too many people are using MV Oxygen Trading at the moment. This page will try again by itself in <span id="s">{{ $retryAfter ?? 10 }}</span> seconds.</p>
        <p><a href="{{ url()->current() }}">Try again now</a></p>
    </div>
    <script nonce="{{ \Illuminate\Support\Facades\Vite::cspNonce() }}">
        (function () {
            var s = {{ (int) ($retryAfter ?? 10) }}, el = document.getElementById('s');
            setInterval(function () { if (s > 0) { s--; el.textContent = s; } }, 1000);
        })();
    </script>
</body>
</html>
