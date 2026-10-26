/**
 * Every number field in the app (amounts, cash, quantities) takes plain
 * digits and one decimal point, and nothing more.
 *
 * A browser's number field accepts "e", "+" and "-" (5e19 is a valid number
 * to it), and its `max` only binds the arrow buttons: a quantity of
 * 50,000,000,000,000,000,000 went through and the total read ₱3.95e+24.
 * One listener here covers all of them, typed or pasted, on a keyboard or a
 * phone:
 *  - "e", "E" and "+" never get in; "-" only where the field allows below 0;
 *  - the phone shows its number pad (inputmode), which has no "e";
 *  - a value over the field's `max`, or over 9 digits before the point,
 *    is brought back to it as it is typed.
 * The server checks the same (App\Rules\Money, quantity max).
 */

const MAX_WHOLE_DIGITS = 9; // ₱999,999,999 at most

function numberField(target: EventTarget | null): HTMLInputElement | null {
    return target instanceof HTMLInputElement && target.type === 'number' && !target.readOnly && !target.disabled ? target : null;
}

const allowsNegative = (input: HTMLInputElement) => input.min !== '' && Number(input.min) < 0;

function blocked(input: HTMLInputElement, text: string): boolean {
    return /[eE+]/.test(text) || (text.includes('-') && !allowsNegative(input));
}

// Set the value the way typing does, so React's onChange sees it.
const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;

function clamp(input: HTMLInputElement): void {
    const raw = input.value;
    if (raw === '') return;

    let next = raw;
    const [whole, fraction] = raw.replace('-', '').split('.');
    if (whole.length > MAX_WHOLE_DIGITS) {
        next = (raw.startsWith('-') ? '-' : '') + whole.slice(0, MAX_WHOLE_DIGITS) + (fraction !== undefined ? `.${fraction}` : '');
    }
    if (input.max !== '' && Number(next) > Number(input.max)) {
        next = input.max;
    }

    if (next !== raw && setValue) {
        setValue.call(input, next);
        input.dispatchEvent(new Event('input', { bubbles: true }));
    }
}

export function guardNumberInputs(): void {
    // Keyboards.
    window.addEventListener(
        'keydown',
        (e) => {
            const input = numberField(e.target);
            if (input && e.key.length === 1 && blocked(input, e.key)) e.preventDefault();
        },
        { capture: true },
    );

    // Phones and anything else that inserts text without a usable keydown.
    window.addEventListener(
        'beforeinput',
        (e) => {
            const input = numberField(e.target);
            if (input && e.data && blocked(input, e.data)) e.preventDefault();
        },
        { capture: true },
    );

    // Pasting "5e19" or "₱1,500": keep the digits and the point only.
    window.addEventListener(
        'paste',
        (e) => {
            const input = numberField(e.target);
            const text = e.clipboardData?.getData('text') ?? '';
            if (!input || /^\d*\.?\d*$/.test(text.trim())) return;
            e.preventDefault();
            const cleaned = text.replace(/[^\d.]/g, '').replace(/(\..*)\./g, '$1');
            if (cleaned && setValue) {
                setValue.call(input, cleaned);
                input.dispatchEvent(new Event('input', { bubbles: true }));
            }
        },
        { capture: true },
    );

    // Over max or over 9 digits: back to the limit as it is typed.
    window.addEventListener(
        'input',
        (e) => {
            const input = numberField(e.target);
            if (input) clamp(input);
        },
        { capture: true },
    );

    // The phone's number pad, which has no "e" key at all.
    window.addEventListener(
        'focusin',
        (e) => {
            const input = numberField(e.target);
            if (input && !input.inputMode) {
                input.inputMode = input.step === '1' ? 'numeric' : 'decimal';
            }
        },
        { capture: true },
    );
}
