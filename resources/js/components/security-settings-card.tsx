import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { router } from '@inertiajs/react';
import { ShieldCheck } from 'lucide-react';
import { useState } from 'react';

/**
 * Settings → Security: two-factor login and trusted devices.
 *
 * Customers get an ON/OFF switch that asks for their password, as Facebook
 * does. The admin sees "Always on" and where the codes go, with no switch.
 */

export interface SecuritySettings {
    testAccount?: boolean;
    twoFactorEnabled: boolean;
    alwaysOn: boolean;
    codeEmail: string | null;
    trustedDevices: number;
    trustDays: number;
}

export function SecuritySettingsCard({ security }: { security: SecuritySettings }) {
    const [confirming, setConfirming] = useState(false);
    const [password, setPassword] = useState('');
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);

    const turningOn = !security.twoFactorEnabled;

    const save = () => {
        setBusy(true);
        router.post('/settings/two-factor', { enabled: turningOn, password }, {
            preserveScroll: true,
            onSuccess: () => {
                setConfirming(false);
                setPassword('');
                setError('');
            },
            onError: (errors) => setError(errors.password ?? errors.enabled ?? 'Could not save. Please try again.'),
            onFinish: () => setBusy(false),
        });
    };

    const forget = () => {
        router.post('/settings/trusted-devices/forget', {}, { preserveScroll: true });
    };

    return (
        <Card>
            <CardHeader>
                <CardTitle className="flex items-center gap-2">
                    <ShieldCheck className="h-5 w-5" />
                    Security
                </CardTitle>
                <CardDescription>Two-factor login and the devices that skip it</CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
                <div className="flex items-start justify-between gap-4">
                    <div>
                        <p className="font-medium text-gray-800 dark:text-gray-100">Two-factor authentication</p>
                        <p className="text-sm text-gray-500 dark:text-gray-400">
                            {security.testAccount
                                ? 'This test account signs in with a password only. OTP is not required.'
                                : security.alwaysOn
                                ? `Always on for the admin account. Codes are sent to ${security.codeEmail ?? 'the admin code email'}.`
                                : `Ask for a code from your email (${security.codeEmail ?? ''}) when signing in.`}
                        </p>
                    </div>
                    {security.testAccount ? (
                        <span className="shrink-0 rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-800">TEST ACCOUNT</span>
                    ) : security.alwaysOn ? (
                        <span className="shrink-0 rounded-full bg-blue-700 px-3 py-1 text-xs font-semibold text-white">ALWAYS ON</span>
                    ) : (
                        <button
                            type="button"
                            role="switch"
                            aria-checked={security.twoFactorEnabled}
                            aria-label="Two-factor authentication"
                            onClick={() => setConfirming(true)}
                            className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${security.twoFactorEnabled ? 'bg-green-600' : 'bg-gray-300 dark:bg-gray-600'}`}
                        >
                            <span
                                className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all ${security.twoFactorEnabled ? 'left-6' : 'left-1'}`}
                            />
                        </button>
                    )}
                </div>

                <div className="flex flex-col gap-3 border-t pt-4 sm:flex-row sm:items-center sm:justify-between dark:border-gray-700">
                    <div>
                        <p className="font-medium text-gray-800 dark:text-gray-100">
                            Trusted devices: {security.trustedDevices}
                        </p>
                        <p className="text-sm text-gray-500 dark:text-gray-400">
                            Browsers where you ticked "Don't ask again" skip the code for {security.trustDays} days.
                        </p>
                    </div>
                    <Button type="button" variant="outline" onClick={forget} disabled={security.trustedDevices === 0} className="border-red-300 text-red-700 hover:bg-red-50">
                        Forget all devices
                    </Button>
                </div>
            </CardContent>

            <Dialog open={confirming} onOpenChange={(open) => { setConfirming(open); if (!open) { setPassword(''); setError(''); } }}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>{turningOn ? 'Turn on two-factor login?' : 'Turn off two-factor login?'}</DialogTitle>
                        <DialogDescription>
                            {turningOn
                                ? 'You will be asked for a code from your email each time you sign in on a new device.'
                                : 'You will sign in with your password only. Anyone who learns your password could sign in.'}{' '}
                            Enter your password to confirm.
                        </DialogDescription>
                    </DialogHeader>
                    <div>
                        <Label htmlFor="two-factor-password">Password</Label>
                        <Input
                            id="two-factor-password"
                            type="password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            autoComplete="current-password"
                            className="mt-1"
                        />
                        {error && <p className="mt-1 text-sm text-red-600">{error}</p>}
                    </div>
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => setConfirming(false)}>Cancel</Button>
                        <Button type="button" onClick={save} disabled={busy || !password} className={turningOn ? '' : 'bg-red-600 hover:bg-red-700'}>
                            {busy ? 'Saving…' : turningOn ? 'Turn on' : 'Turn off'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </Card>
    );
}
