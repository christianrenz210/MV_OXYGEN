import { toast } from 'sonner';

export type ToastType = 'success' | 'error' | 'warning' | 'info';

/**
 * Drop-in replacement for the old `showAlert(title, message, type)` pattern
 * that opened an AlertModal — same signature, but fires a non-blocking,
 * auto-dismissing toast instead.
 */
export function showAlert(title: string, message: string, type: ToastType = 'info') {
    const options = { description: message };

    switch (type) {
        case 'success':
            return toast.success(title, options);
        case 'error':
            return toast.error(title, options);
        case 'warning':
            return toast.warning(title, options);
        default:
            return toast.info(title, options);
    }
}
