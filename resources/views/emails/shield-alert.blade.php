<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Flood detected - MV Oxygen Trading</title>
    <style>
        body {
            font-family: Arial, sans-serif;
            line-height: 1.6;
            color: #333;
            max-width: 600px;
            margin: 0 auto;
            padding: 20px;
            background-color: #f4f4f4;
        }
        .container {
            background-color: #ffffff;
            padding: 30px;
            border-radius: 10px;
            box-shadow: 0 0 10px rgba(0,0,0,0.1);
        }
        .logo {
            color: #1E88E5;
            font-size: 24px;
            font-weight: bold;
            margin-bottom: 10px;
        }
        .box {
            border-left: 4px solid #B45309;
            background-color: #FEF3E2;
            padding: 12px 16px;
            margin: 20px 0;
        }
        .box.on {
            border-left-color: #17663A;
            background-color: #E7F4EC;
        }
        .button {
            display: inline-block;
            background-color: #1E88E5;
            color: #ffffff !important;
            padding: 10px 18px;
            border-radius: 6px;
            text-decoration: none;
            font-weight: bold;
        }
        .footer {
            margin-top: 30px;
            font-size: 12px;
            color: #888;
        }
    </style>
</head>
<body>
    <div class="container">
        <div class="logo">MV Oxygen Trading</div>

        @if ($kind === 'on')
            <h2>A flood was detected. The shield is on.</h2>
            <div class="box on">
                <strong>Vercel Attack Challenge Mode is ON until {{ $until }}</strong> (Manila time).<br>
                Every visitor gets a browser check for about a second. Scripts and bots are stopped at Vercel's edge,
                so the flood no longer reaches the site or uses up the Vercel allowance.
            </div>
            <p>What set it off: {{ $why }}.</p>
            <p>It switches itself off at the end time. If the flood is still going, it turns on again, for at most {{ $maxHours }} hours in a row.
               Payment updates from Airwallex still get through.</p>
        @elseif ($kind === 'manual')
            <h2>A flood was detected. Please turn on Attack Challenge Mode.</h2>
            <div class="box">
                <strong>The shield could not be switched on automatically.</strong><br>
                Either the Vercel token is not set up yet, or Vercel refused the request.
            </div>
            <p>What was detected: {{ $why }}.</p>
            <p>Turn it on from the Vercel dashboard: Project &rarr; Firewall &rarr; Attack Challenge Mode. Turn it off when the flood is over.</p>
        @else
            <h2>Still flooding after {{ $maxHours }} hours.</h2>
            <div class="box">
                <strong>The automatic shield has stopped switching itself on</strong>, so customers are not checked forever.
            </div>
            <p>Latest: {{ $why }}.</p>
            <p>If the site is still being flooded, keep the shield on by hand from the Security page or the Vercel dashboard.</p>
        @endif

        <p><a class="button" href="{{ $securityUrl }}">Open Admin &rarr; Security</a></p>

        <div class="footer">
            Sent to every admin of MV Oxygen Trading. One email per flood, not per request.
        </div>
    </div>
</body>
</html>
