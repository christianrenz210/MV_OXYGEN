<!DOCTYPE html>
{{--
    A server error on a refresh or typed URL (a click inside the app is
    handled by the React ServerErrorModal instead). Self-contained on purpose:
    no Vite assets, no database, nothing that could be the thing that broke.
    Same look, wording and redirect rules as the React modal.
--}}
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="robots" content="noindex">
    <title>Something went wrong - {{ config('app.name', 'MV Oxygen') }}</title>
    <style>
        *, *::before, *::after { box-sizing: border-box; }
        body { margin: 0; min-height: 100vh; font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif;
               background: #f3f4f6; color: #1f2937; }
        .backdrop { position: fixed; inset: 0; display: flex; align-items: center; justify-content: center; padding: 16px;
                    background: rgba(0, 0, 0, .5); }
        .card { width: 100%; max-width: 28rem; background: #fff; border-radius: 12px; padding: 24px;
                box-shadow: 0 25px 50px -12px rgba(0, 0, 0, .25); }
        .head { display: flex; align-items: center; gap: 12px; margin-bottom: 12px; }
        .icon { flex: none; width: 40px; height: 40px; border-radius: 9999px; background: #fef3c7; color: #d97706;
                display: flex; align-items: center; justify-content: center; }
        h1 { margin: 0; font-size: 1.25rem; font-weight: 700; }
        p { margin: 0 0 12px; font-size: .875rem; line-height: 1.5; color: #4b5563; }
        .ref { margin: 16px 0; padding: 8px 12px; border-radius: 8px; background: #f3f4f6; font-size: .8rem; color: #4b5563; }
        .ref strong { font-family: ui-monospace, SFMono-Regular, Consolas, monospace; color: #1f2937; }
        .buttons { display: flex; gap: 8px; }
        .btn { flex: 1; display: inline-flex; align-items: center; justify-content: center; padding: 9px 16px; border-radius: 8px;
               font-size: .875rem; font-weight: 600; text-decoration: none; cursor: pointer; border: 1px solid transparent; font-family: inherit; }
        .primary { background: #2563eb; color: #fff; }
        .primary:hover { background: #1d4ed8; }
        .secondary { background: #fff; color: #374151; border-color: #d1d5db; }
        .secondary:hover { background: #f9fafb; }
        details { margin-top: 16px; font-size: .75rem; }
        summary { cursor: pointer; color: #6b7280; }
        pre { margin: 8px 0 0; max-height: 16rem; overflow: auto; padding: 8px; border-radius: 6px; background: #111827; color: #e5e7eb;
              white-space: pre-wrap; word-break: break-word; }
        @media (prefers-color-scheme: dark) {
            body { background: #111827; color: #f3f4f6; }
            .card { background: #1f2937; }
            h1 { color: #f3f4f6; }
            p, .ref { color: #9ca3af; }
            .ref { background: #111827; }
            .ref strong { color: #f3f4f6; }
            .icon { background: rgba(120, 53, 15, .4); color: #fbbf24; }
            .secondary { background: #1f2937; color: #e5e7eb; border-color: #4b5563; }
            .secondary:hover { background: #374151; }
        }
    </style>
</head>
<body>
<div class="backdrop" role="dialog" aria-modal="true" aria-labelledby="error-title">
    <div class="card">
        <div class="head">
            <div class="icon" aria-hidden="true">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>
                </svg>
            </div>
            <h1 id="error-title">Something went wrong on our side</h1>
        </div>

        <p>The server could not finish your request ({{ $status }}). Please try again in a moment.</p>
        @if ($target)
            <p id="countdown">We're taking you to {{ $signedIn && $target !== $home ? 'your dashboard' : 'the home page' }} in <strong id="seconds">5</strong> seconds…</p>
        @endif

        <div class="ref">Error reference: <strong>{{ $reference }}</strong> <span>(quote it when you report the problem)</span></div>

        <div class="buttons">
            @if ($target)
                <a class="btn primary" id="go" href="{{ $target }}">{{ $signedIn && $target !== $home ? 'Go to Dashboard now' : 'Go to Home now' }}</a>
            @endif
            <button type="button" class="btn secondary" id="retry">Try again</button>
        </div>

        @if ($details)
            <details>
                <summary>Show details (local only)</summary>
                <pre>{{ $details['class'] }}: {{ $details['message'] }}

{{ $details['location'] }}

{{ $details['trace'] }}</pre>
            </details>
        @endif
    </div>
</div>

{{-- Inline scripts carry the page's CSP nonce; an onclick= attribute would be refused. --}}
<script nonce="{{ \Illuminate\Support\Facades\Vite::cspNonce() }}">
    document.getElementById('retry').addEventListener('click', function () { window.location.reload(); });
</script>
@if ($target)
<script nonce="{{ \Illuminate\Support\Facades\Vite::cspNonce() }}">
    (function () {
        var target = @json($target);
        // Same guard as the React modal: at most two automatic redirects in
        // 30 seconds, so a page that keeps failing cannot bounce forever.
        var key = 'mv-error-redirects', now = Date.now(), recent = [];
        try { recent = JSON.parse(sessionStorage.getItem(key) || '[]').filter(function (t) { return now - t < 30000; }); } catch (e) {}
        if (recent.length >= 2) {
            var line = document.getElementById('countdown');
            if (line) line.textContent = 'This keeps failing, so we stopped redirecting you. Try again in a moment.';
            return;
        }

        var left = 5, el = document.getElementById('seconds');
        var go = function () {
            try { recent.push(Date.now()); sessionStorage.setItem(key, JSON.stringify(recent)); } catch (e) {}
            window.location.replace(target);
        };
        var timer = setInterval(function () {
            left -= 1;
            if (el) el.textContent = String(Math.max(left, 0));
            if (left <= 0) { clearInterval(timer); go(); }
        }, 1000);
        document.getElementById('go').addEventListener('click', function (e) { e.preventDefault(); clearInterval(timer); go(); });
    })();
</script>
@endif
</body>
</html>
