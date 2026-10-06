{{-- The fake Vercel "deployment paused" page shown to attackers (App\Support\PausedDecoy): a copy of the page Vercel showed while the project was really paused on 6 Oct. public/paused.html is this page for the edge. --}}
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>503: SERVICE_UNAVAILABLE</title>
<style>
html { -webkit-text-size-adjust: 100%; }
body { margin: 0; background: #fff; color: #000; font-family: "Helvetica Neue", Helvetica, Arial, sans-serif; line-height: 1.5; }
main { display: flex; min-height: 100vh; align-items: center; justify-content: center; padding: 16px; box-sizing: border-box; }
.page { width: 100%; max-width: 588px; }
.status { margin: 0 0 24px; padding: 2px 0 2px 22px; border-left: 2px solid #50e3c2; font-size: 20px; line-height: 26px; color: #333; }
.status.down { border-color: #ee0055; }
.status strong { color: #111; font-weight: 600; }
.box { margin: 32px 0 34px; padding: 22px 21px; border: 1px solid #eaeaea; border-radius: 5px; }
.box p { margin: 0; font-size: 16px; color: #333; }
.box p + p { margin-top: 12px; }
.box .title { margin-bottom: 20px; color: #000; }
.box strong { font-weight: 600; color: #000; }
code { font-family: Menlo, Monaco, "Lucida Console", "Liberation Mono", "Courier New", monospace; font-size: 14px; color: #000; }
ul { margin: 0; padding: 0; list-style: none; }
li { position: relative; margin: 0 0 14px; padding-left: 24px; font-size: 16px; color: #000; }
li::before { content: "\2013"; position: absolute; left: 6px; color: #ccc; }
a { color: #0070f3; text-decoration: none; }
a:hover { text-decoration: underline; }
@media (max-width: 600px) { .status { font-size: 18px; } code { word-break: break-all; } }
</style>
</head>
<body>
<main>
<div class="page">
    <p class="status down"><strong>This Deployment</strong> is paused by the owner.</p>
    <p class="status"><strong>Your connection</strong> is working correctly.</p>
    <p class="status"><strong>Vercel</strong> is working correctly.</p>

    <div class="box">
        <p class="title"><strong>503</strong>: SERVICE_UNAVAILABLE</p>
        <p>Code: <code>`DEPLOYMENT_PAUSED`</code></p>
        <p>ID: <code>`{{ $requestId }}`</code></p>
    </div>

    <ul>
        <li>If you are a visitor, contact the website owner or try again later.</li>
        <li>If you are the owner, please <a href="https://vercel.com/docs/errors/DEPLOYMENT_PAUSED" target="_blank" rel="noopener noreferrer">read this documentation section</a> or <a href="https://vercel.com/dashboard" target="_blank" rel="noopener noreferrer">resume service</a>.</li>
    </ul>
</div>
</main>
</body>
</html>
