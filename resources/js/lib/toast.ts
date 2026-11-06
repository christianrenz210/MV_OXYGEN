import Swal, { type SweetAlertOptions } from 'sweetalert2';

export type ToastType = 'success' | 'error' | 'warning' | 'info';
export type ConfirmType = 'warning' | 'danger' | 'info';

/** Shared by every popup, and by the pages that build their own. */
export const alertDefaults = {
    // The app has its own scrolling and page scrollbar; leave them alone.
    heightAuto: false,
    scrollbarPadding: false,
    buttonsStyling: false,
    customClass: {
        popup: 'app-alert',
        title: 'app-alert-title',
        htmlContainer: 'app-alert-text',
        confirmButton: 'app-alert-confirm',
        cancelButton: 'app-alert-cancel',
        denyButton: 'app-alert-cancel',
    },
} satisfies SweetAlertOptions;

const askDefaults = (type: ConfirmType) =>
    ({
        ...alertDefaults,
        icon: type === 'info' ? 'question' : 'warning',
        showCancelButton: true,
        reverseButtons: true,
        customClass: { ...alertDefaults.customClass, confirmButton: `app-alert-confirm app-alert-confirm-${type}` },
    }) satisfies SweetAlertOptions;

/**
 * Every success, error and warning in the app, as a SweetAlert popup. Success
 * and info close on their own; errors and warnings wait for OK. `text`, not
 * `html`: messages can carry what a customer typed.
 */
export function showAlert(title: string, message: string, type: ToastType = 'info') {
    const autoClose = type === 'success' || type === 'info';

    return Swal.fire({
        ...alertDefaults,
        icon: type,
        title,
        text: message,
        confirmButtonText: 'OK',
        timer: autoClose ? 2500 : undefined,
        timerProgressBar: autoClose,
    });
}

/** Ask before doing something. Resolves true when confirmed. */
export async function showConfirm({
    title,
    message,
    confirmText = 'Confirm',
    cancelText = 'Cancel',
    type = 'warning',
}: {
    title: string;
    message: string;
    confirmText?: string;
    cancelText?: string;
    type?: ConfirmType;
}): Promise<boolean> {
    const result = await Swal.fire({
        ...askDefaults(type),
        title,
        text: message,
        confirmButtonText: confirmText,
        cancelButtonText: cancelText,
        focusCancel: type === 'danger',
    });

    return result.isConfirmed;
}

/**
 * Ask for a typed answer or a reason from a list. Resolves null when cancelled.
 * Choosing `otherOption` asks for the detail next, and the answer becomes
 * "Other — what they typed".
 */
export async function showPrompt({
    title,
    message,
    placeholder = 'Enter your response...',
    defaultValue = '',
    confirmText = 'Submit',
    cancelText = 'Cancel',
    type = 'info',
    options,
    otherOption = 'Other',
    detailPlaceholder = 'Briefly describe the reason',
}: {
    title: string;
    message: string;
    placeholder?: string;
    defaultValue?: string;
    confirmText?: string;
    cancelText?: string;
    type?: ConfirmType;
    options?: string[];
    otherOption?: string;
    detailPlaceholder?: string;
}): Promise<string | null> {
    const usesOptions = Array.isArray(options) && options.length > 0;
    const required = (value: string) => (value.trim() === '' ? 'Please fill this in.' : null);
    const buttons = { confirmButtonText: confirmText, cancelButtonText: cancelText };

    const answer = await Swal.fire({
        ...askDefaults(type),
        ...buttons,
        title,
        text: message,
        input: usesOptions ? 'select' : 'textarea',
        inputOptions: usesOptions ? Object.fromEntries(options.map((option) => [option, option])) : undefined,
        inputPlaceholder: placeholder,
        inputValue: defaultValue,
        inputValidator: required,
    });
    if (!answer.isConfirmed) return null;

    const value = String(answer.value).trim();
    if (!usesOptions || value !== otherOption) return value;

    // "Other" on its own says nothing, so the note replaces it.
    const detail = await Swal.fire({
        ...askDefaults(type),
        ...buttons,
        title,
        input: 'text',
        inputPlaceholder: detailPlaceholder,
        inputAttributes: { maxlength: '200' },
        inputValidator: required,
    });

    return detail.isConfirmed ? `${otherOption} — ${String(detail.value).trim()}` : null;
}

let toasts = Promise.resolve();

/**
 * A small corner notice for things that happen in the background. SweetAlert
 * shows one popup at a time, so these wait their turn: a live update must not
 * close a confirm someone is reading.
 */
export function showToast(message: string) {
    toasts = toasts.then(async () => {
        while (Swal.isVisible()) {
            await new Promise((resolve) => setTimeout(resolve, 500));
        }

        await Swal.fire({
            toast: true,
            position: 'top-end',
            icon: 'info',
            title: message,
            showConfirmButton: false,
            timer: 3500,
            timerProgressBar: true,
            customClass: { popup: 'app-toast' },
        });
    });
}
