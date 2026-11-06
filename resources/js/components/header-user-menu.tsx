import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { UserMenuContent } from '@/components/user-menu-content';
import { useInitials } from '@/hooks/use-initials';
import { type SharedData } from '@/types';
import { storageUrl } from '@/utils/storage';
import { router, usePage } from '@inertiajs/react';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { OpenShiftWarning, useOpenShift } from '@/components/open-shift-warning';

/**
 * The signed-in account in the top bar: avatar, its menu, and the logout
 * confirmation. Every portal keeps the profile here, not at the foot of the
 * sidebar, so it sits in the same place whoever is signed in.
 */
export function HeaderUserMenu() {
    const { auth } = usePage<SharedData>().props;
    const getInitials = useInitials();
    const [showLogoutModal, setShowLogoutModal] = useState(false);
    const [isLoggingOut, setIsLoggingOut] = useState(false);
    const openShift = useOpenShift();

    const handleLogout = () => {
        setIsLoggingOut(true);
        router.post(route('logout'), {}, {
            onFinish: () => {
                setIsLoggingOut(false);
                setShowLogoutModal(false);
            },
        });
    };

    return (
        <>
            <DropdownMenu>
                <DropdownMenuTrigger asChild>
                    <Button variant="ghost" className="size-10 rounded-full p-1" aria-label="Account menu">
                        <Avatar className="size-8 overflow-hidden rounded-full">
                            <AvatarImage
                                src={auth.user.profile_image ? storageUrl(auth.user.profile_image) : undefined}
                                alt={auth.user.name}
                                onError={(e) => {
                                    e.currentTarget.style.display = 'none';
                                }}
                            />
                            <AvatarFallback className="rounded-lg bg-neutral-200 text-black dark:bg-neutral-700 dark:text-white">
                                {getInitials(auth.user.name)}
                            </AvatarFallback>
                        </Avatar>
                    </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent className="w-56" align="end">
                    <UserMenuContent user={auth.user} setShowLogoutModal={setShowLogoutModal} />
                </DropdownMenuContent>
            </DropdownMenu>

            {showLogoutModal &&
                createPortal(
                    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4 backdrop-blur-sm">
                        <div className="w-full max-w-sm rounded-lg bg-white p-6 shadow-xl animate-in fade-in zoom-in duration-200 dark:bg-gray-800" onClick={(e) => e.stopPropagation()}>
                            <h3 className="mb-2 text-lg font-semibold text-gray-900 dark:text-gray-100">{openShift ? 'Shift still open' : 'Confirm Logout'}</h3>
                            {openShift ? (
                                <OpenShiftWarning shift={openShift} onEndShift={() => setShowLogoutModal(false)} />
                            ) : (
                                <p className="mb-6 text-gray-600 dark:text-gray-300">Are you sure you want to log out?</p>
                            )}
                            <div className="flex justify-end gap-3">
                                <button
                                    type="button"
                                    onClick={() => setShowLogoutModal(false)}
                                    disabled={isLoggingOut}
                                    className="rounded-lg bg-gray-200 px-4 py-2 text-gray-800 transition-colors hover:bg-gray-300 disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                    {openShift ? 'Close' : 'Cancel'}
                                </button>
                                {/* No logout while the shift is open: End Shift Now above is the way out. */}
                                {!openShift && (
                                    <button
                                        type="button"
                                        onClick={handleLogout}
                                        disabled={isLoggingOut}
                                        className="flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-white transition-colors hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
                                    >
                                        {isLoggingOut ? 'Logging out...' : 'Log out'}
                                    </button>
                                )}
                            </div>
                        </div>
                    </div>,
                    document.body,
                )}
        </>
    );
}
