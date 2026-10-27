import { useState, useEffect, useRef } from 'react';
import { Bell, CheckCircle, AlertCircle, Package, Calendar, X, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { usePage, router } from '@inertiajs/react';
import { type SharedData } from '@/types';

interface Notification {
    id: number;
    type: 'info' | 'warning' | 'success' | 'error';
    title: string;
    message: string;
    time?: string;
    read: boolean;
    link?: string;
    created_at: string;
}

/** How long a new-notification toast stays before it fades away. */
const TOAST_MS = 6000;

/**
 * The newest notification this browser has already seen, per account, so a
 * page change (which mounts this again) does not toast the same one twice.
 */
const seenKey = (userId: number | string | undefined) => `mv-notifications-seen-${userId ?? 'guest'}`;
const readSeen = (key: string): number | null => {
    try {
        const v = localStorage.getItem(key);
        return v === null ? null : Number(v) || 0;
    } catch {
        return null;
    }
};
const writeSeen = (key: string, id: number) => {
    try {
        localStorage.setItem(key, String(id));
    } catch {
        // No storage (private mode): toasts may repeat after a reload, nothing worse.
    }
};

export function Notifications() {
    const [isOpen, setIsOpen] = useState(false);
    const [notifications, setNotifications] = useState<Notification[]>([]);
    const [serverUnreadCount, setServerUnreadCount] = useState(0);
    const [loading, setLoading] = useState(false);
    const { auth } = usePage<SharedData>().props;
    const user = auth?.user;
    const isAdmin = user?.role === 'admin';

    // New notifications pop up as toasts just under the bell: not a modal, no backdrop.
    const [toasts, setToasts] = useState<Notification[]>([]);
    const seenRef = useRef<number | null>(null);
    const key = seenKey(user?.id);
    const dismissToast = (id: number) => setToasts((t) => t.filter((n) => n.id !== id));

    // Unread ones newer than the last seen become toasts. The first time on a
    // browser nothing pops up: what is already there is not new.
    const announce = (list: Notification[]) => {
        const newest = list.reduce((max, n) => Math.max(max, n.id), 0);
        const seen = seenRef.current ?? readSeen(key);
        if (seen !== null) {
            const fresh = list.filter((n) => n.id > seen && !n.read).slice(0, 3);
            if (fresh.length) {
                setToasts((t) => [...fresh, ...t.filter((x) => !fresh.some((f) => f.id === x.id))].slice(0, 3));
                fresh.forEach((n) => window.setTimeout(() => dismissToast(n.id), TOAST_MS));
            }
        }
        const next = Math.max(seen ?? 0, newest);
        seenRef.current = next;
        writeSeen(key, next);
    };

    // Fetch notifications from API
    const fetchNotifications = async () => {
        try {
            setLoading(true);
            const response = await fetch('/notifications', {
                method: 'GET',
                headers: {
                    'Accept': 'application/json',
                    'Content-Type': 'application/json',
                },
                credentials: 'same-origin',
            });

            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }

            const data = await response.json();
            const list: Notification[] = data.notifications || [];
            setNotifications(list);
            announce(list);
            // The endpoint returns only the newest 10, so counting this list
            // would cap the badge at 10 and hide the rest. The server sends the
            // true total separately.
            setServerUnreadCount(
                typeof data.unread_count === 'number'
                    ? data.unread_count
                    : list.filter((n) => !n.read).length,
            );
        } catch (error) {
            console.error('Failed to fetch notifications:', error);
            // Set empty notifications on error to prevent infinite loading
            setNotifications([]);
            setServerUnreadCount(0);
        } finally {
            setLoading(false);
        }
    };

    // Fetch notifications when component mounts
    useEffect(() => {
        fetchNotifications();
    }, []);

    // Fetch notifications when dropdown opens (to get latest)
    useEffect(() => {
        if (isOpen) {
            fetchNotifications();
        }
    }, [isOpen]);

    // Auto-refresh notifications every 15 seconds
    useEffect(() => {
        const interval = setInterval(() => {
            fetchNotifications();
        }, 15000); // 15 seconds, so a new one pops up soon after it arrives

        return () => clearInterval(interval);
    }, []);

    const handleNotificationClick = async (notification: Notification) => {
        const wasUnread = !notification.read;
        dismissToast(notification.id);

        // Update local state immediately for better UX
        setNotifications(prev =>
            prev.map(n => n.id === notification.id ? { ...n, read: true } : n)
        );
        if (wasUnread) {
            setServerUnreadCount(count => Math.max(0, count - 1));
        }

        try {
            // Mark as read in backend
            await fetch(`/notifications/${notification.id}/read`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-CSRF-TOKEN': document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') || '',
                    'Accept': 'application/json',
                },
                credentials: 'same-origin',
            });

            // Navigate if link exists
            if (notification.link) {
                router.visit(notification.link);
            }
        } catch (error) {
            console.error('Failed to mark notification as read:', error);
            // Revert state if failed
            setNotifications(prev =>
                prev.map(n => n.id === notification.id ? { ...n, read: false } : n)
            );
            if (wasUnread) {
                setServerUnreadCount(count => count + 1);
            }
        }
    };
    
    const handleMarkAllAsRead = async () => {
        try {
            await fetch('/notifications/read-all', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-CSRF-TOKEN': document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') || '',
                    'Accept': 'application/json',
                },
                credentials: 'same-origin',
            });

            // Update local state
            setNotifications(prev => prev.map(n => ({ ...n, read: true })));
            setServerUnreadCount(0);
        } catch (error) {
            console.error('Failed to mark all notifications as read:', error);
        }
    };

    const unreadCount = serverUnreadCount;

    const getIcon = (type: Notification['type']) => {
        switch (type) {
            case 'success':
                return <CheckCircle className="w-4 h-4 text-green-500" />;
            case 'warning':
                return <AlertCircle className="w-4 h-4 text-yellow-500" />;
            case 'error':
                return <AlertCircle className="w-4 h-4 text-red-500" />;
            case 'info':
            default:
                return <Package className="w-4 h-4 text-blue-500 dark:text-blue-300" />;
        }
    };

    const getIconBg = (type: Notification['type']) => {
        switch (type) {
            case 'success':
                return 'bg-green-100 dark:bg-green-900/40';
            case 'warning':
                return 'bg-yellow-100 dark:bg-yellow-900/40';
            case 'error':
                return 'bg-red-100 dark:bg-red-900/40';
            case 'info':
            default:
                return 'bg-blue-100 dark:bg-blue-500/20';
        }
    };

    return (
        <div className="relative">
            <Button
                variant="ghost"
                size="sm"
                onClick={() => setIsOpen(!isOpen)}
                aria-expanded={isOpen}
                aria-label={`Notifications${unreadCount > 0 ? `, ${unreadCount} unread` : ''}`}
                className="relative h-12 w-12 sm:h-9 sm:w-9 p-0 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg"
            >
                <Bell className={`h-6 w-6 sm:h-5 sm:w-5 ${loading ? 'animate-pulse text-blue-500' : 'text-gray-600 dark:text-gray-300'}`} />
                {unreadCount > 0 && (
                    <Badge
                        variant="destructive"
                        className="absolute top-1 right-1 sm:-top-1 sm:-right-1 w-5 h-5 p-0 flex items-center justify-center text-xs"
                    >
                        {unreadCount > 9 ? '9+' : unreadCount}
                    </Badge>
                )}
            </Button>

            {/* New notifications, under the bell; hidden while the list itself is open. */}
            {!isOpen && toasts.length > 0 && (
                <div className="absolute right-0 top-full z-50 mt-2 flex w-[min(20rem,calc(100vw-2rem))] flex-col gap-2" aria-live="polite">
                    {toasts.map((notification) => (
                        <div
                            key={notification.id}
                            role="status"
                            className="animate-fadeInUp flex items-start gap-3 rounded-xl border border-gray-200 bg-white p-3 shadow-lg dark:border-gray-700 dark:bg-gray-800"
                        >
                            <button type="button" onClick={() => handleNotificationClick(notification)} className="flex min-w-0 flex-1 items-start gap-3 text-left">
                                <span className={`flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full ${getIconBg(notification.type)}`}>
                                    {getIcon(notification.type)}
                                </span>
                                <span className="min-w-0 flex-1">
                                    <span className="block truncate text-sm font-semibold text-gray-800 dark:text-gray-100">{notification.title}</span>
                                    <span className="mt-0.5 line-clamp-2 block text-sm text-gray-600 dark:text-gray-300">{notification.message}</span>
                                </span>
                            </button>
                            <button
                                type="button"
                                onClick={() => dismissToast(notification.id)}
                                className="-mr-1 -mt-1 rounded-md p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-600 dark:hover:bg-gray-700 dark:hover:text-gray-200"
                                aria-label="Dismiss"
                            >
                                <X className="h-4 w-4" />
                            </button>
                        </div>
                    ))}
                </div>
            )}

            {isOpen && (
                <>
                    {/* Backdrop */}
                    <div
                        className="fixed inset-0 z-40 bg-black/40 sm:bg-transparent"
                        onClick={() => setIsOpen(false)}
                    />

                    {/* Mobile: bottom sheet. Desktop (sm+): anchored dropdown. */}
                    <Card className="fixed inset-x-0 bottom-0 rounded-b-none rounded-t-2xl sm:absolute sm:inset-x-auto sm:bottom-auto sm:right-0 sm:top-full sm:mt-2 sm:w-80 sm:rounded-lg z-50 shadow-lg border max-h-[85vh] sm:max-h-none flex flex-col">
                        <div className="mx-auto mt-2 h-1 w-10 rounded-full bg-gray-300 dark:bg-gray-600 sm:hidden" />
                        <CardContent className="p-0 flex flex-col min-h-0">
                            {/* Header */}
                            <div className="flex items-center justify-between p-4 border-b dark:border-gray-700">
                                <h3 className="font-semibold text-gray-800 dark:text-gray-100">Notifications</h3>
                                <div className="flex items-center gap-1">
                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        onClick={fetchNotifications}
                                        disabled={loading}
                                        className="h-10 w-10 sm:h-8 sm:w-8 p-0 hover:bg-gray-100 dark:hover:bg-gray-700"
                                        title="Refresh notifications"
                                    >
                                        <RefreshCw className={`h-5 w-5 sm:h-4 sm:w-4 ${loading ? 'animate-spin' : ''}`} />
                                    </Button>
                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        onClick={() => setIsOpen(false)}
                                        className="h-10 w-10 sm:h-8 sm:w-8 p-0 hover:bg-gray-100 dark:hover:bg-gray-700"
                                    >
                                        <X className="h-5 w-5 sm:h-4 sm:w-4" />
                                    </Button>
                                </div>
                            </div>

                            {/* Notifications List */}
                            <div className="overflow-y-auto max-h-[60vh] sm:max-h-96">
                                {loading ? (
                                    <div className="p-8 text-center text-gray-500">
                                        <div className="animate-spin w-6 h-6 border-2 border-blue-500 border-t-transparent rounded-full mx-auto mb-2"></div>
                                        <p className="text-sm">Loading notifications...</p>
                                    </div>
                                ) : notifications.length > 0 ? (
                                    notifications.map((notification) => (
                                        <div
                                            key={notification.id}
                                            onClick={() => handleNotificationClick(notification)}
                                            className={`p-4 border-b dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-700/60 cursor-pointer transition-colors ${
                                                !notification.read ? 'bg-blue-50 dark:bg-blue-500/15' : ''
                                            }`}
                                        >
                                            <div className="flex items-start gap-3">
                                                <div className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 ${getIconBg(notification.type)}`}>
                                                    {getIcon(notification.type)}
                                                </div>
                                                <div className="flex-1 min-w-0">
                                                    <div className="flex items-start justify-between gap-2">
                                                        <h4 className="font-medium text-sm text-gray-800 dark:text-gray-100 truncate">
                                                            {notification.title}
                                                        </h4>
                                                        {!notification.read && (
                                                            <div className="w-2 h-2 bg-blue-500 rounded-full flex-shrink-0 mt-1" />
                                                        )}
                                                    </div>
                                                    <p className="text-sm text-gray-600 dark:text-gray-300 mt-1">
                                                        {notification.message}
                                                    </p>
                                                    <div className="flex items-center gap-2 mt-2">
                                                        <Calendar className="w-3 h-3 text-gray-400" />
                                                        <span className="text-xs text-gray-500 dark:text-gray-400">
                                                            {notification.time || new Date(notification.created_at).toLocaleString()}
                                                        </span>
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    ))
                                ) : (
                                    <div className="p-8 text-center text-gray-500 dark:text-gray-400">
                                        <Bell className="w-8 h-8 mx-auto mb-2 text-gray-300 dark:text-gray-600" />
                                        <p className="text-sm">No notifications</p>
                                    </div>
                                )}
                            </div>

                            {/* Footer */}
                            {notifications.length > 0 && (
                                <div className="p-3 border-t bg-gray-50 dark:border-gray-700 dark:bg-gray-900/40">
                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        onClick={handleMarkAllAsRead}
                                        className="w-full h-11 sm:h-8 text-sm text-blue-600 hover:text-blue-700 dark:text-blue-300 dark:hover:text-blue-200"
                                    >
                                        Mark all as read
                                    </Button>
                                </div>
                            )}
                        </CardContent>
                    </Card>
                </>
            )}
        </div>
    );
}
