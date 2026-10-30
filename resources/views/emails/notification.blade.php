<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>{{ $title }} - MV Oxygen Trading</title>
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
            border-left: 4px solid #1E88E5;
            background-color: #E8F1FC;
            padding: 12px 16px;
            margin: 20px 0;
        }
        .box.success {
            border-left-color: #17663A;
            background-color: #E7F4EC;
        }
        .box.warning {
            border-left-color: #B45309;
            background-color: #FEF3E2;
        }
        .box.error {
            border-left-color: #B91C1C;
            background-color: #FDECEC;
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

        <p>Hi {{ $name }},</p>
        <h2>{{ $title }}</h2>
        <div class="box {{ in_array($kind, ['success', 'warning', 'error'], true) ? $kind : '' }}">
            {{ $body }}
        </div>

        <p><a class="button" href="{{ $openUrl }}">Open in MV Oxygen</a></p>

        <div class="footer">
            You will also find this in the notifications bell when you sign in.
            We only email the important updates.
        </div>
    </div>
</body>
</html>
