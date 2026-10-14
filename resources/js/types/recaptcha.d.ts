// Google reCAPTCHA v2 (explicit render) as loaded from recaptcha/api.js.
interface ReCaptchaV2 {
    ready: (callback: () => void) => void;
    render: (container: string | HTMLElement, parameters: Record<string, unknown>) => number;
    reset: (widgetId?: number) => void;
}

interface Window {
    grecaptcha?: ReCaptchaV2;
    onRecaptchaSuccess?: (token: string) => void;
    onRecaptchaExpired?: () => void;
}
