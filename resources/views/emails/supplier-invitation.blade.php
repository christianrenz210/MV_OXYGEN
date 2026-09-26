<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Supplier Portal Invitation</title>
    <style>
        body {
            font-family: Arial, sans-serif;
            line-height: 1.6;
            color: #333;
            max-width: 600px;
            margin: 0 auto;
            padding: 20px;
        }
        .header {
            background: linear-gradient(135deg, #17663a 0%, #0f4d2a 100%);
            color: white;
            padding: 30px;
            text-align: center;
            border-radius: 10px 10px 0 0;
        }
        .header h1 { margin: 0; font-size: 22px; }
        .header p { margin: 6px 0 0; opacity: .9; font-size: 14px; }
        .content {
            background: #f9f9f9;
            padding: 30px;
            border-radius: 0 0 10px 10px;
        }
        .details {
            background: white;
            padding: 20px;
            border-radius: 8px;
            margin: 20px 0;
        }
        .details table { width: 100%; border-collapse: collapse; }
        .details td { padding: 8px 0; vertical-align: top; font-size: 14px; }
        .details td.label {
            color: #6b7c72;
            width: 42%;
            text-transform: uppercase;
            font-size: 11px;
            letter-spacing: .5px;
        }
        .button {
            display: inline-block;
            background: #17663a;
            color: #ffffff !important;
            padding: 14px 28px;
            border-radius: 8px;
            text-decoration: none;
            font-weight: bold;
        }
        .cta { text-align: center; margin: 28px 0; }
        .fallback {
            font-size: 12px;
            color: #6b7c72;
            word-break: break-all;
            background: #eef3f0;
            padding: 12px;
            border-radius: 6px;
        }
        .note {
            font-size: 13px;
            color: #6b7c72;
            border-left: 3px solid #17663a;
            padding-left: 12px;
            margin-top: 22px;
        }
        .footer {
            text-align: center;
            font-size: 12px;
            color: #9aa89f;
            margin-top: 24px;
        }
    </style>
</head>
<body>
    <div class="header">
        <h1>
            @if($isResend)
                Your supplier portal link
            @else
                You have been invited to the supplier portal
            @endif
        </h1>
        <p>MV Oxygen Trading</p>
    </div>

    <div class="content">
        <p>Hello{{ $contactPerson ? ' ' . $contactPerson : '' }},</p>

        @if($isResend)
            <p>
                Here is your link to set a password for the
                <strong>MV Oxygen Trading</strong> supplier portal again. Any link sent
                earlier no longer works.
            </p>
        @else
            <p>
                <strong>MV Oxygen Trading</strong> has registered
                <strong>{{ $supplierName }}</strong> as a supplier and opened a portal account
                for you. From the portal you can manage your product list and prices, and see
                the purchase orders sent to you.
            </p>
        @endif

        <div class="details">
            <table>
                <tr>
                    <td class="label">Supplier</td>
                    <td><strong>{{ $supplierName }}</strong></td>
                </tr>
                @if($supplierCode)
                <tr>
                    <td class="label">Supplier code</td>
                    <td>{{ $supplierCode }}</td>
                </tr>
                @endif
                @if($plantName)
                <tr>
                    <td class="label">Plant / Primary location</td>
                    <td>{{ $plantName }}</td>
                </tr>
                @endif
                <tr>
                    <td class="label">Sign in with</td>
                    <td>{{ $loginEmail }}</td>
                </tr>
            </table>
        </div>

        <p>Choose your own password to finish setting up the account:</p>

        <div class="cta">
            <a href="{{ $setPasswordUrl }}" class="button">Set my password</a>
        </div>

        <p style="font-size:13px;color:#6b7c72;">
            If the button does not work, copy this address into your browser:
        </p>
        <p class="fallback">{{ $setPasswordUrl }}</p>

        <div class="note">
            This link expires in {{ $expiresInHours }} hours. If it does, use
            <strong>Forgot password</strong> on the sign-in page with the address above,
            or ask MV Oxygen Trading to send the invitation again.
        </div>

        <div class="note">
            Nobody at MV Oxygen Trading knows or sets your password &mdash; you choose it
            yourself from this link.
        </div>
    </div>

    <div class="footer">
        <p>
            MV Oxygen Trading &middot; Oxygen Tank Rental Services<br>
            You are receiving this because your company was registered as a supplier.
            If you were not expecting it, you can ignore this email.
        </p>
    </div>
</body>
</html>
