import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { usePage } from '@inertiajs/react';
import { PartyPopper, Sparkles } from 'lucide-react';
import { useEffect, useState } from 'react';

/**
 * Shown once on the first page after signing in (FinishSignIn::greet):
 * "Welcome New User" on an account's first sign-in, "Welcome Back User" after.
 */

interface Welcome {
    new: boolean;
    name: string;
}

export function WelcomeModal() {
    const welcome = usePage<{ flash?: { welcome?: Welcome | null } }>().props.flash?.welcome ?? null;
    const [shown, setShown] = useState<Welcome | null>(null);

    useEffect(() => {
        if (welcome) setShown(welcome);
    }, [welcome]);

    const Icon = shown?.new ? PartyPopper : Sparkles;

    return (
        <Dialog open={shown !== null} onOpenChange={(open) => !open && setShown(null)}>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <div className="flex flex-col items-center text-center">
                        <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-blue-100 dark:bg-blue-900/40">
                            <Icon className="h-8 w-8 text-blue-600 dark:text-blue-300" />
                        </div>
                        <DialogTitle className="text-2xl">{shown?.new ? 'Welcome New User' : 'Welcome Back User'}</DialogTitle>
                        <DialogDescription className="mt-2 text-lg font-semibold text-gray-800 dark:text-gray-100">{shown?.name}</DialogDescription>
                    </div>
                </DialogHeader>
                <button
                    type="button"
                    onClick={() => setShown(null)}
                    className="mt-2 w-full rounded-lg bg-blue-600 px-6 py-3 font-medium text-white hover:bg-blue-700"
                >
                    Continue
                </button>
            </DialogContent>
        </Dialog>
    );
}
