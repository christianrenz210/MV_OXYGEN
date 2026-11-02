import { Head, useForm, router } from '@inertiajs/react';
import { LoaderCircle, Eye, EyeOff, ArrowLeft, UserPlus, Shield, CheckCircle, Info, AlertTriangle, Mail, Hourglass, RotateCcw, X } from 'lucide-react';
import { FormEventHandler, useState, useEffect } from 'react';
import { formatPhoneNumber, stripCountryCode, sanitizePhoneDigits } from '@/utils/phone';
import { showAlert } from '@/lib/toast';

import InputError from '@/components/input-error';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import TermsModal from '@/components/terms-modal';
import PrivacyModal from '@/components/privacy-modal';
import { GoogleButton } from '@/components/google-button';
import { ThemeToggle } from '@/components/theme-toggle';
import { NAME_SUFFIXES, nameOnly } from '@/lib/utils';
import { addressPartError } from '@/lib/address';

declare global {
    interface Window {
        onRecaptchaSuccess?: (token: string) => void;
        onRecaptchaExpired?: () => void;
    }
}

interface RegisterForm {
    first_name: string;
    middle_name: string;
    last_name: string;
    suffix: string;
    email: string;
    phone?: string;
    password: string;
    password_confirmation: string;
    accept_terms: boolean;
    barangay: string;
    street: string;
    house_no: string;
    [key: string]: string | number | boolean | Blob | File | null | undefined;
}

interface RegisterProps {
    status?: string;
    otp_sent?: string;
    otp_error?: string;
    user_id?: string;
    otp_code?: string;
    recaptchaSiteKey?: string;
    googleEnabled?: boolean;
    barangays?: string[];
    streetSuggestions?: Record<string, string[]>;
}

export default function Register({ status, otp_sent, otp_error, user_id, otp_code, recaptchaSiteKey, googleEnabled = false, barangays = [], streetSuggestions = {} }: RegisterProps) {
    const [showPassword, setShowPassword] = useState(false);
    const [showConfirmPassword, setShowConfirmPassword] = useState(false);
    const [passwordStrength, setPasswordStrength] = useState(0);
    const [passwordStrengthText, setPasswordStrengthText] = useState('Enter a password');
    const [passwordStrengthColor, setPasswordStrengthColor] = useState('text-gray-600 dark:text-gray-400');
    const [passwordMatch, setPasswordMatch] = useState<'empty' | 'match' | 'nomatch'>('empty');
    const [showOtpModal, setShowOtpModal] = useState(false);
    const [showSuccessModal, setShowSuccessModal] = useState(false);
    const [otpCode, setOtpCode] = useState('');
    const [userId, setUserId] = useState('');
    const [testOtpCode, setTestOtpCode] = useState('');
    const [recaptchaToken, setRecaptchaToken] = useState('');
    const [recaptchaError, setRecaptchaError] = useState('');
    const [recaptchaLoaded, setRecaptchaLoaded] = useState(false);
    const [showTermsModal, setShowTermsModal] = useState(false);
    const [showPrivacyModal, setShowPrivacyModal] = useState(false);

    // The theme as the page shows it, so reCAPTCHA can follow a Light/Dark switch.
    const [isDark, setIsDark] = useState(() => typeof document !== 'undefined' && document.documentElement.classList.contains('dark'));
    useEffect(() => {
        const html = document.documentElement;
        const observer = new MutationObserver(() => setIsDark(html.classList.contains('dark')));
        observer.observe(html, { attributes: true, attributeFilter: ['class'] });
        return () => observer.disconnect();
    }, []);

    // Shared look of the text fields and selects, light and dark (as on Login).
    const FIELD = 'rounded-lg border border-gray-200 bg-white text-gray-900 placeholder:text-gray-500 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100 dark:placeholder:text-gray-400 focus-visible:border-[#1D5BF0] focus-visible:ring-[3px] focus-visible:ring-[#DBEAFE] dark:focus-visible:border-[#7692FF] dark:focus-visible:ring-[rgba(118,146,255,.2)] focus:outline-none';
    const LABEL = 'form-label font-semibold text-[#374151] dark:text-[#ABD2FA]';
    const EYE = 'absolute right-0 top-0 h-full px-3 flex items-center rounded-r-lg border border-l-0 bg-[#F9FAFB] text-[#6B7280] hover:text-[#111827] dark:bg-[#122463] dark:text-[#8FA6E0] dark:hover:text-white transition-colors';

    // Register form data
    const { data, setData, post, processing, errors, reset } = useForm<RegisterForm>({
        first_name: '',
        middle_name: '',
        last_name: '',
        suffix: '',
        email: '',
        phone: '',
        password: '',
        password_confirmation: '',
        accept_terms: false,
        recaptcha_token: '',
        barangay: '',
        street: '',
        house_no: '',
    });

    // Password requirements state
    const [requirements, setRequirements] = useState({ length: false, letters: false, number: false, mixedCase: false, special: false });

    // The form is split into steps so a first-time customer sees a few fields
    // at a time. Every step stays mounted (only hidden), so typed values and
    // the reCAPTCHA widget — rendered once into its container — survive moving
    // back and forth.
    const STEPS = ['Your Name', 'Contact', 'Address', 'Password', 'Finish'] as const;
    const LAST_STEP = STEPS.length - 1;
    const [step, setStep] = useState(0);
    const [stepError, setStepError] = useState('');

    // Which step each server-side field error belongs to, so a rejected submit
    // lands the customer on the field that needs fixing.
    const FIELD_STEP: Record<string, number> = {
        first_name: 0, middle_name: 0, last_name: 0, suffix: 0,
        email: 1, phone: 1,
        barangay: 2, street: 2, house_no: 2,
        password: 3, password_confirmation: 3,
        recaptcha_token: 4, accept_terms: 4,
    };

    const checkStep = (n: number): string => {
        if (n === 0) {
            if (!data.first_name.trim()) return 'Please enter your first name.';
            if (!data.last_name.trim()) return 'Please enter your last name.';
        }
        if (n === 1) {
            if (!data.email.trim()) return 'Please enter your email address.';
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email.trim())) return 'Please enter a valid email address.';
            const digits = (data.phone || '').replace(/^\+63/, '');
            if (digits && !/^9\d{9}$/.test(digits)) return 'Phone number must be 10 digits starting with 9, or leave it blank.';
        }
        if (n === 2) {
            if (!data.barangay) return 'Please choose your barangay.';
            if (!data.street.trim()) return 'Please enter your street.';
            const addressProblem = addressPartError(data.street, 'street') || addressPartError(data.house_no, 'house');
            if (addressProblem) return addressProblem;
        }
        if (n === 3) {
            if (!(requirements.length && requirements.letters && requirements.number)) return 'Your password must have at least 8 characters, a letter and a number.';
            if (data.password !== data.password_confirmation) return 'The passwords do not match.';
        }
        return '';
    };

    const [checkingContact, setCheckingContact] = useState(false);
    const [contactTaken, setContactTaken] = useState<{ email?: string | null; phone?: string | null }>({});

    // Contact step: ask the server whether the email or number is taken, so
    // the customer hears it here rather than only after the last step.
    const contactIsFree = async (): Promise<boolean> => {
        setCheckingContact(true);
        try {
            const token = document.querySelector<HTMLMetaElement>('meta[name="csrf-token"]')?.content ?? '';
            const res = await fetch('/register/check-contact', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-CSRF-TOKEN': token },
                body: JSON.stringify({ email: data.email.trim(), phone: data.phone || '' }),
            });
            // Throttled or offline: let them carry on; the final submit still checks.
            if (!res.ok) return true;
            const taken = (await res.json()) as { email: string | null; phone: string | null };
            setContactTaken(taken);
            if (taken.email || taken.phone) {
                setStepError(taken.email ?? taken.phone ?? '');
                return false;
            }
            return true;
        } catch {
            return true;
        } finally {
            setCheckingContact(false);
        }
    };

    const goNext = async () => {
        const problem = checkStep(step);
        setStepError(problem);
        if (problem) return;
        if (step === 1 && !(await contactIsFree())) return;
        setStep((n) => Math.min(n + 1, LAST_STEP));
    };

    // Furthest step reached, so its number (and every one before it) can be
    // clicked to jump straight there.
    const [maxStep, setMaxStep] = useState(0);
    useEffect(() => setMaxStep((m) => Math.max(m, step)), [step]);

    const goTo = async (target: number) => {
        if (target === step || target > maxStep) return;
        if (target < step) {
            setStepError('');
            setStep(target);
            return;
        }
        // Going forward: each step on the way must still be valid.
        for (let n = step; n < target; n++) {
            const problem = checkStep(n);
            if (problem) {
                setStep(n);
                setStepError(problem);
                return;
            }
            if (n === 1 && !(await contactIsFree())) {
                setStep(1);
                return;
            }
        }
        setStepError('');
        setStep(target);
    };

    const goPrev = () => {
        setStepError('');
        setStep((n) => Math.max(n - 1, 0));
    };

    const submit: FormEventHandler = (e) => {
        e.preventDefault();

        // Enter on an earlier step means "next", not "create the account".
        if (step < LAST_STEP) {
            goNext();
            return;
        }
        
        // reCAPTCHA temporarily bypassed
        
        // Check if terms are accepted
        if (!data.accept_terms) {
            setRecaptchaError('You must accept the Terms & Conditions to register.');
            return;
        }
        
        // Submit form
        post(route('register'), {
            onSuccess: (page: any) => {
                // Handle successful registration
                if (page.props.otp_code) {
                    setTestOtpCode(String(page.props.otp_code));
                }
                if (page.props.user_id) {
                    setUserId(String(page.props.user_id));
                    setShowOtpModal(true);
                }
                // Reset password fields after successful registration
                reset('password', 'password_confirmation');
            },
            onError: (errs) => {
                const steps = Object.keys(errs).map((k) => FIELD_STEP[k] ?? LAST_STEP);
                if (steps.length) setStep(Math.min(...steps));
            },
        });
    };

    const checkPasswordStrength = (password: string) => {
        // The first two are what the server actually enforces; the rest only
        // lift the rating, they are not required to register.
        const reqs = {
            length: password.length >= 8,
            letters: /[A-Za-z]/.test(password),
            number: /[0-9]/.test(password),
            mixedCase: /[a-z]/.test(password) && /[A-Z]/.test(password),
            special: /[^A-Za-z0-9\s]/.test(password),
        };

        setRequirements(reqs);

        const meetsPolicy = reqs.length && reqs.letters && reqs.number;
        const bonus = (reqs.mixedCase ? 1 : 0) + (reqs.special ? 1 : 0) + (password.length >= 12 ? 1 : 0);

        if (password.length === 0) {
            setPasswordStrength(0);
            setPasswordStrengthText('Password strength: —');
            setPasswordStrengthColor('text-gray-600');
        } else if (!meetsPolicy) {
            setPasswordStrength(33);
            setPasswordStrengthText('Password strength: Weak');
            setPasswordStrengthColor('text-red-600');
        } else if (bonus <= 1) {
            setPasswordStrength(66);
            setPasswordStrengthText('Password strength: Fair');
            setPasswordStrengthColor('text-amber-600');
        } else {
            setPasswordStrength(100);
            setPasswordStrengthText('Password strength: Strong');
            setPasswordStrengthColor('text-green-600');
        }
    };

    const checkPasswordMatch = () => {
        if (data.password_confirmation.length === 0) {
            setPasswordMatch('empty');
        } else if (data.password === data.password_confirmation) {
            setPasswordMatch('match');
        } else {
            setPasswordMatch('nomatch');
        }
    };

    const handleOtpSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        // Handle OTP verification
        router.post(route('otp.verify.post'), { otp: otpCode, user_id: userId });
    };

    const handleResendOtp = () => {
        router.post(route('otp.resend'), { user_id: userId }, {
            onSuccess: (page) => {
                if (page.props.otp_code) {
                    setTestOtpCode(typeof page.props.otp_code === 'string' ? page.props.otp_code : '');
                }
            },
        });
    };

    const capitalizeName = (name: string) => {
        return name
            .toLowerCase()
            .split(' ')
            .map(word => word.charAt(0).toUpperCase() + word.slice(1))
            .join(' ');
    };

    // Simple reCAPTCHA callback setup
    useEffect(() => {
        if (!recaptchaSiteKey) {
            setRecaptchaLoaded(true);
            return;
        }

        // Set up global callbacks
        (window as any).onRecaptchaSuccess = (token: string) => {
            setRecaptchaToken(token);
            setData('recaptcha_token', token);
        };

        (window as any).onRecaptchaExpired = () => {
            setRecaptchaToken('');
            setData('recaptcha_token', '');
        };

        let widgetId: number | undefined;
        const renderWidget = () => {
            if (!recaptchaSiteKey || !(window as any).grecaptcha) return;
            const container = document.getElementById('recaptcha-container');
            if (!container) return;
            (window as any).grecaptcha.ready(() => {
                // reCAPTCHA cannot change theme once drawn, so it is drawn again
                // in the new one (a fresh widget, so the tick is asked for again).
                container.innerHTML = '';
                const slot = document.createElement('div');
                container.appendChild(slot);
                setRecaptchaToken('');
                setData('recaptcha_token', '');
                widgetId = (window as any).grecaptcha.render(slot, {
                    sitekey: recaptchaSiteKey,
                    theme: isDark ? 'dark' : 'light',
                    callback: 'onRecaptchaSuccess',
                    'expired-callback': 'onRecaptchaExpired',
                });
            });
        };

        let script = document.querySelector<HTMLScriptElement>('script[src*="recaptcha/api.js"]');
        if (!script) {
            script = document.createElement('script');
            script.src = 'https://www.google.com/recaptcha/api.js?render=explicit';
            script.async = true;
            script.defer = true;
            script.onload = renderWidget;
            document.head.appendChild(script);
        } else {
            renderWidget();
        }

        setRecaptchaLoaded(true);

        return () => {
            delete (window as any).onRecaptchaSuccess;
            delete (window as any).onRecaptchaExpired;
            if ((window as any).grecaptcha && widgetId !== undefined) {
                (window as any).grecaptcha.reset(widgetId);
            }
        };
    }, [recaptchaSiteKey, setData, isDark]);

    useEffect(() => {
        checkPasswordMatch();
    }, [data.password, data.password_confirmation]);

    useEffect(() => {
        if (status || otp_sent) {
            setShowSuccessModal(true);
        }
    }, [status, otp_sent]);

    useEffect(() => {
        if (user_id) {
            setUserId(user_id);
            setShowOtpModal(true);
        }
        if (otp_code) {
            setTestOtpCode(otp_code);
        }
    }, [user_id, otp_code]);

    return (
        <div className="min-h-screen bg-[#F6F7F9] dark:bg-[#091540] flex items-center justify-center py-4">
            <Head title="Register" />
            
            <div className="w-full max-w-6xl px-4">
                <div className="bg-white border border-[#E5E7EB] dark:bg-[#0E1D52] dark:border-[#1F3277] rounded-2xl shadow-xl overflow-hidden animate-fadeInUp" style={{ minHeight: '500px' }}>
                    <div className="flex flex-col lg:flex-row">
                        {/* Left Image Column */}
                        {/* No entrance animation here: .animate-fadeInUp starts at opacity 0, and a
                            CSS animation does not run while the element is display:none. Below lg this
                            column is hidden, so crossing the breakpoint could leave it invisible. */}
                        <div
                            className="lg:w-1/2 relative hidden lg:flex items-center justify-center bg-gradient-to-br from-[#EAF3FF] to-[#F7FBFF] dark:from-[#060F30] dark:to-[#122463]"
                        >
                            {/* The artwork is an illustration with wide white margins, so it is
                                contained and centred rather than cropped to fill this tall column
                                (object-cover lands entirely on the empty area and shows nothing). */}
                            <img
                                src="/images/hero-image.png"
                                alt="Oxygen cylinders"
                                className="w-full max-w-sm h-auto object-contain p-8"
                            />

                        </div>
                        
                        {/* Right Form Column */}
                        <div className="relative lg:w-1/2 flex items-center justify-center p-3 pt-16 md:p-4 md:pt-16 bg-white dark:bg-[#0E1D52]">
                            {/* Light / Dark, as on Login and the rest of the app. */}
                            <ThemeToggle variant="pill" className="absolute top-5 right-5" />
                            <div className="w-full animate-fadeInUp" style={{ maxWidth: '350px', animationDelay: '0.4s' }}>
                                {/* Back to Home */}
                                <div className="mb-3 animate-fadeInUp" style={{ animationDelay: '0.5s' }}>
                                    <a 
                                        href="/" 
                                        className="flex items-center gap-2 text-decoration-none text-[#1D5BF0] hover:text-[#1440B8] dark:text-[#ABD2FA] dark:hover:text-white transition-colors"
                                    >
                                        <ArrowLeft className="w-4 h-4" />
                                        <span>Back to Home</span>
                                    </a>
                                </div>
                                
                                {/* Welcome Title */}
                                <div className="mb-4 animate-fadeInUp" style={{ animationDelay: '0.6s' }}>
                                    <h1 
                                        className="fw-bold mb-1 italic text-[#1E88E5] dark:text-[#EAF3FE]"
                                        style={{ fontSize: '2.5rem' }}
                                    >
                                        Create your account
                                    </h1>
                                    <p className="text-gray-600 dark:text-gray-400 mb-0" style={{ fontSize: '0.95rem' }}>
                                        Create an account to request and track oxygen tank rentals.
                                    </p>
                                </div>

                                {/* Test OTP Code Alert */}
                                {testOtpCode && (
                                    <div className="alert alert-warning alert-dismissible fade show mb-3 animate-fadeIn" role="alert">
                                        <Info className="w-4 h-4 me-2" />
                                        <strong>For Testing:</strong> Your OTP code is <strong>{testOtpCode}</strong><br />
                                        <small>Email sending appears to have issues. Use this code to verify your account.</small>
                                        <button 
                                            type="button" 
                                            className="btn-close" 
                                            onClick={() => setTestOtpCode('')}
                                        />
                                    </div>
                                )}

                                {/* Came from "Continue with Google" on Login, but there is no account yet */}
                                {/* Session Status */}
                                {(status || otp_sent || otp_error) && (
                                    <div className={`alert ${otp_error ? 'alert-warning' : status || otp_sent ? 'alert-success' : 'alert-info'} mt-3 animate-fadeIn`} role="alert">
                                        {otp_error && <AlertTriangle className="w-4 h-4 me-2" />}
                                        {status && <CheckCircle className="w-4 h-4 me-2" />}
                                        {otp_sent && <Info className="w-4 h-4 me-2" />}
                                        {status || otp_sent || otp_error}
                                    </div>
                                )}

                                <form
                                    onSubmit={submit}
                                    className="animate-fadeInUp"
                                    style={{ animationDelay: '0.7s' }}
                                >
                                    <p className="mb-3 text-sm text-gray-600 dark:text-gray-400">
                                        Fields marked <span className="text-red-600">*</span> are required.
                                    </p>

                                    {/* Step indicator */}
                                    <ol className="mb-4 flex items-center gap-2" aria-label="Registration steps">
                                        {STEPS.map((label, i) => {
                                            // ✓ only for a step that was passed with Next and is still
                                            // filled in correctly; a step merely reached (e.g. Contact
                                            // after going back to Name) is only highlighted.
                                            const done = i !== step && i < maxStep && !checkStep(i);
                                            const reached = i !== step && i <= maxStep;
                                            return (
                                            <li key={label} className="flex flex-1">
                                                {/* A step already reached can be clicked to go back (or forward again). */}
                                                <button
                                                    type="button"
                                                    onClick={() => goTo(i)}
                                                    disabled={i > maxStep || i === step || checkingContact}
                                                    className="group flex flex-1 flex-col items-center gap-1 rounded-lg bg-transparent p-0 enabled:cursor-pointer disabled:cursor-default focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1D5BF0]"
                                                    aria-current={i === step ? 'step' : undefined}
                                                    aria-label={`Step ${i + 1}: ${label}`}
                                                >
                                                    <span
                                                        className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold transition-all ${
                                                            i === step
                                                                ? 'bg-blue-600 text-white dark:bg-[#1B2CC1]'
                                                                : done
                                                                  ? 'bg-green-500 text-white group-hover:scale-110 group-hover:ring-2 group-hover:ring-green-300 dark:group-hover:ring-green-700'
                                                                  : reached
                                                                    ? 'bg-blue-100 text-blue-700 ring-2 ring-blue-400 group-hover:scale-110 dark:bg-[#122463] dark:text-[#ABD2FA] dark:ring-[#7692FF]'
                                                                    : 'bg-gray-200 text-gray-500 dark:bg-[#1F3277] dark:text-[#8FA6E0]'
                                                        }`}
                                                    >
                                                        {done ? '✓' : i + 1}
                                                    </span>
                                                    <span className={`text-[11px] ${i === step ? 'font-semibold text-blue-700 dark:text-white' : reached ? 'text-gray-700 group-hover:underline dark:text-[#ABD2FA]' : 'text-gray-500 dark:text-[#8FA6E0]'}`}>{label}</span>
                                                </button>
                                            </li>
                                            );
                                        })}
                                    </ol>

                                    {/* Step 1 — name */}
                                    <div className={step === 0 ? '' : 'hidden'}>
                                    {/* Name, collected in parts */}
                                    <div className="mb-3 grid grid-cols-1 gap-3">
                                        <div>
                                            <Label htmlFor="first_name" className={LABEL}>
                                                First Name <span className="text-red-600">*</span>
                                            </Label>
                                            <Input
                                                id="first_name"
                                                type="text"
                                                className={`w-full transition-all duration-300 ${FIELD}`}
                                                value={data.first_name}
                                                onChange={(e) => setData('first_name', capitalizeName(nameOnly(e.target.value)))}
                                                required
                                                autoFocus
                                                autoComplete="given-name"
                                                placeholder="Juan"
                                            />
                                            <InputError message={errors.first_name} />
                                        </div>

                                        <div>
                                            <Label htmlFor="middle_name" className={LABEL}>
                                                Middle Name <span className="fw-normal text-gray-600 dark:text-gray-400">(optional)</span>
                                            </Label>
                                            <Input
                                                id="middle_name"
                                                type="text"
                                                className={`w-full transition-all duration-300 ${FIELD}`}
                                                value={data.middle_name}
                                                onChange={(e) => setData('middle_name', capitalizeName(nameOnly(e.target.value)))}
                                                autoComplete="additional-name"
                                                placeholder="Santos"
                                            />
                                            <InputError message={errors.middle_name} />
                                        </div>

                                        <div>
                                            <Label htmlFor="last_name" className={LABEL}>
                                                Last Name <span className="text-red-600">*</span>
                                            </Label>
                                            <Input
                                                id="last_name"
                                                type="text"
                                                className={`w-full transition-all duration-300 ${FIELD}`}
                                                value={data.last_name}
                                                onChange={(e) => setData('last_name', capitalizeName(nameOnly(e.target.value)))}
                                                required
                                                autoComplete="family-name"
                                                placeholder="Dela Cruz"
                                            />
                                            <InputError message={errors.last_name} />
                                        </div>

                                        <div>
                                            <Label htmlFor="suffix" className={LABEL}>
                                                Suffix <span className="fw-normal text-gray-600 dark:text-gray-400">(optional)</span>
                                            </Label>
                                            <select
                                                id="suffix"
                                                className={`h-9 w-full px-3 text-sm transition-all duration-300 ${FIELD}`}
                                                value={data.suffix}
                                                onChange={(e) => setData('suffix', nameOnly(e.target.value))}
                                                autoComplete="honorific-suffix"
                                            >
                                                <option value="">None</option>
                                                {NAME_SUFFIXES.map((x) => (
                                                    <option key={x} value={x}>{x}</option>
                                                ))}
                                            </select>
                                            <InputError message={errors.suffix} />
                                        </div>
                                    </div>

                                    </div>

                                    {/* Step 2 — contact */}
                                    <div className={step === 1 ? '' : 'hidden'}>
                                    {/* Email Address */}
                                    <div className="mb-3">
                                        <Label htmlFor="email" className={LABEL}>
                                            Email Address <span className="text-red-600">*</span>
                                        </Label>
                                        <Input
                                            id="email"
                                            type="email"
                                            className={`w-full transition-all duration-300 ${FIELD}`}
                                            value={data.email}
                                            onChange={(e) => {
                                                setData('email', e.target.value);
                                                setContactTaken((t) => ({ ...t, email: null }));
                                            }}
                                            required
                                            placeholder="Enter your email"
                                        />
                                        <InputError message={contactTaken.email || errors.email} />
                                    </div>

                                    {/* Phone Number */}
                                    <div className="mb-3">
                                        <Label htmlFor="phone" className={LABEL}>
                                            Phone Number (Optional)
                                        </Label>
                                        <div className="flex items-center gap-2">
                                            <span className="text-gray-600 dark:text-gray-400 text-sm font-medium">+63</span>
                                            <Input
                                                id="phone"
                                                type="tel"
                                                inputMode="numeric"
                                                maxLength={10}
                                                className={`w-full transition-all duration-300 ${FIELD}`}
                                                value={stripCountryCode(data.phone || '')}
                                                onChange={(e) => {
                                                    const digits = sanitizePhoneDigits(e.target.value);
                                                    setData('phone', formatPhoneNumber(digits));
                                                    setContactTaken((t) => ({ ...t, phone: null }));
                                                }}
                                                placeholder="9XXXXXXXXX"
                                            />
                                        </div>
                                        <InputError message={contactTaken.phone || errors.phone} />
                                    </div>

                                    </div>

                                    {/* Step 3 — default address */}
                                    <div className={step === 2 ? '' : 'hidden'}>
                                        <p className="mb-3 text-sm text-gray-600 dark:text-gray-400">
                                            Your default delivery address. It is filled in for you when you request a rental, and you can still choose another address then.
                                        </p>
                                        <div className="mb-3">
                                            <Label htmlFor="barangay" className={LABEL}>
                                                Barangay <span className="text-red-600">*</span>
                                            </Label>
                                            <select
                                                id="barangay"
                                                className={`h-9 w-full px-3 text-sm ${FIELD}`}
                                                value={data.barangay}
                                                onChange={(e) => setData('barangay', e.target.value)}
                                            >
                                                <option value="">Select barangay</option>
                                                {barangays.map((b) => (
                                                    <option key={b} value={b}>{b}</option>
                                                ))}
                                            </select>
                                            <InputError message={errors.barangay} />
                                        </div>
                                        <div className="mb-3">
                                            <Label htmlFor="street" className={LABEL}>
                                                Street <span className="text-red-600">*</span>
                                            </Label>
                                            <Input
                                                id="street"
                                                type="text"
                                                list="street-suggestions"
                                                disabled={!data.barangay}
                                                className={`w-full transition-all duration-300 disabled:opacity-60 ${FIELD}`}
                                                value={data.street}
                                                onChange={(e) => setData('street', e.target.value)}
                                                autoComplete="address-line1"
                                                placeholder={data.barangay ? 'e.g., Rizal Street' : 'Choose your barangay first'}
                                            />
                                            <datalist id="street-suggestions">
                                                {(streetSuggestions[data.barangay] ?? []).map((st) => (
                                                    <option key={st} value={st} />
                                                ))}
                                            </datalist>
                                            {data.barangay && (streetSuggestions[data.barangay]?.length ?? 0) > 0 && (
                                                <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">Start typing to pick a street in {data.barangay}, or type your own.</p>
                                            )}
                                            <InputError message={errors.street} />
                                        </div>
                                        <div className="mb-3">
                                            <Label htmlFor="house_no" className={LABEL}>
                                                House No. / Block / Lot <span className="fw-normal text-gray-600 dark:text-gray-400">(optional)</span>
                                            </Label>
                                            <Input
                                                id="house_no"
                                                type="text"
                                                className={`w-full transition-all duration-300 ${FIELD}`}
                                                value={data.house_no}
                                                onChange={(e) => setData('house_no', e.target.value)}
                                                placeholder="e.g., Block 1 Lot 23"
                                            />
                                            <InputError message={errors.house_no} />
                                        </div>
                                        <div className="mb-3">
                                            <Label className={LABEL}>Municipality</Label>
                                            <p className="rounded-lg bg-gray-100 px-3 py-2 text-sm text-gray-700 dark:bg-[#122463] dark:text-gray-200">General Tinio, Nueva Ecija</p>
                                        </div>
                                    </div>

                                    {/* Step 4 — password */}
                                    <div className={step === 3 ? '' : 'hidden'}>
                                    {/* Password */}
                                    <div className="mb-3">
                                        <Label htmlFor="password" className={LABEL}>
                                            Password <span className="text-red-600">*</span>
                                        </Label>
                                        <div className="relative">
                                            <Input
                                                id="password"
                                                type={showPassword ? 'text' : 'password'}
                                                className={`w-full pr-12 ${FIELD}`}
                                                value={data.password}
                                                onChange={(e) => {
                                                    const noSpaces = e.target.value.replace(/\s/g, '');
                                                    setData('password', noSpaces);
                                                    checkPasswordStrength(noSpaces);
                                                }}
                                                onCopy={(e) => {
                                                    e.preventDefault();
                                                    showAlert('Copying disabled', 'For your security, passwords cannot be copied. Please retype it in the confirmation field.', 'warning');
                                                }}
                                                onCut={(e) => {
                                                    e.preventDefault();
                                                    showAlert('Cutting disabled', 'For your security, passwords cannot be cut/copied.', 'warning');
                                                }}
                                                autoComplete="new-password"
                                                required
                                                placeholder="Create a password"
                                            />
                                            <button
                                                type="button"
                                                onClick={() => setShowPassword(!showPassword)}
                                                className={`${EYE} border-gray-200 dark:border-gray-700`}
                                            >
                                                {showPassword ? (
                                                    <EyeOff className="w-4 h-4" />
                                                ) : (
                                                    <Eye className="w-4 h-4" />
                                                )}
                                            </button>
                                        </div>
                                        <InputError message={errors.password} />
                                        
                                        {/* Password Strength Meter */}
                                        <div className="mt-2">
                                            <div className="progress mt-2 !bg-[#e9ecef] dark:!bg-[#1F3277]" style={{ height: '12px', borderRadius: '6px' }}>
                                                <div 
                                                    className="progress-bar" 
                                                    role="progressbar" 
                                                    style={{ 
                                                        width: `${passwordStrength}%`, 
                                                        transition: 'width 0.4s ease, background-color 0.4s ease',
                                                        borderRadius: '6px',
                                                        backgroundColor: passwordStrength <= 33 ? '#dc3545' : passwordStrength <= 66 ? '#ffc107' : '#28a745',
                                                        border: 'none',
                                                        minHeight: '12px'
                                                    }}
                                                />
                                            </div>
                                            <small className={`mt-1 d-block ${passwordStrengthColor}`}>
                                                {passwordStrengthText}
                                            </small>
                                            
                                            {/* Requirements stay visible, so they can be read before typing */}
                                            <div className="mt-2 p-3 bg-gray-100 dark:bg-[#122463] rounded">
                                                <h6 className="fw-semibold mb-2 text-black dark:text-gray-100 small">Your password must have:</h6>
                                                <ul className="mb-0 ps-3 small">
                                                    <li className={requirements.length ? 'text-green-600 dark:text-green-400' : 'text-black dark:text-gray-200'}>
                                                        {requirements.length ? '✓ ' : ''}At least 8 characters
                                                    </li>
                                                    <li className={requirements.letters ? 'text-green-600 dark:text-green-400' : 'text-black dark:text-gray-200'}>
                                                        {requirements.letters ? '✓ ' : ''}At least one letter
                                                    </li>
                                                    <li className={requirements.number ? 'text-green-600 dark:text-green-400' : 'text-black dark:text-gray-200'}>
                                                        {requirements.number ? '✓ ' : ''}At least one number
                                                    </li>
                                                    <li className="text-black dark:text-gray-200">No spaces</li>
                                                </ul>
                                                <p className="mb-0 mt-2 text-gray-600 dark:text-gray-400" style={{ fontSize: '0.75rem' }}>
                                                    Adding capitals, symbols or more length raises the strength rating,
                                                    but is not required.
                                                </p>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Confirm Password */}
                                    <div className="mb-4">
                                        <Label htmlFor="password_confirmation" className={LABEL}>
                                            Confirm password <span className="text-red-600">*</span>
                                        </Label>
                                        <div className="relative">
                                            <Input
                                                id="password_confirmation"
                                                type={showConfirmPassword ? 'text' : 'password'}
                                                className={`w-full pr-12 ${FIELD} ${passwordMatch === 'match' ? '!border-green-600' : passwordMatch === 'nomatch' ? '!border-red-600' : ''}`}
                                                value={data.password_confirmation}
                                                onChange={(e) => setData('password_confirmation', e.target.value.replace(/\s/g, ''))}
                                                onPaste={(e) => {
                                                    e.preventDefault();
                                                    showAlert('Pasting disabled', 'Please retype your password here instead of pasting it — this confirms you typed it correctly.', 'warning');
                                                }}
                                                onCopy={(e) => {
                                                    e.preventDefault();
                                                    showAlert('Copying disabled', 'For your security, passwords cannot be copied.', 'warning');
                                                }}
                                                onCut={(e) => {
                                                    e.preventDefault();
                                                    showAlert('Cutting disabled', 'For your security, passwords cannot be cut/copied.', 'warning');
                                                }}
                                                onDrop={(e) => {
                                                    e.preventDefault();
                                                    showAlert('Action blocked', 'Dragging text into this field is disabled — please type your password.', 'warning');
                                                }}
                                                autoComplete="new-password"
                                                required
                                                placeholder="Confirm your password (please re-type)"
                                            />
                                            <button
                                                type="button"
                                                onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                                                className={`${EYE} ${passwordMatch === 'match' ? 'border-green-600' : passwordMatch === 'nomatch' ? 'border-red-600' : 'border-gray-200 dark:border-gray-700'}`}
                                            >
                                                {showConfirmPassword ? (
                                                    <EyeOff className="w-4 h-4" />
                                                ) : (
                                                    <Eye className="w-4 h-4" />
                                                )}
                                            </button>
                                        </div>
                                        <InputError message={errors.password_confirmation} />
                                        
                                        {/* Password Match Indicator */}
                                        <div className="mt-2">
                                            <div className="progress !bg-[#e9ecef] dark:!bg-[#1F3277]" style={{ height: '4px' }}>
                                                <div 
                                                    className="progress-bar" 
                                                    role="progressbar" 
                                                    style={{ 
                                                        width: passwordMatch !== 'empty' ? '100%' : '0%', 
                                                        transition: 'width 0.3s ease, background-color 0.3s ease',
                                                        backgroundColor: passwordMatch === 'match' ? '#198754' : passwordMatch === 'nomatch' ? '#dc3545' : '#e9ecef'
                                                    }}
                                                />
                                            </div>
                                            <small className={`mt-1 d-block ${passwordMatch === 'match' ? 'text-green-600 fw-semibold' : passwordMatch === 'nomatch' ? 'text-red-600 fw-semibold' : 'text-gray-600 dark:text-gray-400'}`}>
                                                {passwordMatch === 'empty' && <><Info className="w-3 h-3 me-1" />Re-enter your password</>}
                                                {passwordMatch === 'match' && <><CheckCircle className="w-3 h-3 me-1" />Passwords match! ✓</>}
                                                {passwordMatch === 'nomatch' && <><X className="w-3 h-3 me-1" />Passwords do not match ✗</>}
                                            </small>
                                        </div>
                                    </div>

                                    </div>

                                    {/* Step 5 — check and finish */}
                                    <div className={step === LAST_STEP ? '' : 'hidden'}>
                                    <div className="mb-4 rounded-lg border border-gray-200 bg-gray-50 p-3 text-sm text-gray-700 dark:border-[#1F3277] dark:bg-[#122463] dark:text-gray-200">
                                        <p className="font-semibold text-gray-900 dark:text-white">
                                            {[data.first_name, data.middle_name, data.last_name, data.suffix].filter(Boolean).join(' ')}
                                        </p>
                                        <p>{data.email}</p>
                                        {data.phone && <p>{data.phone}</p>}
                                        {data.barangay && (
                                            <p>{[data.house_no, data.street, data.barangay, 'General Tinio, Nueva Ecija'].filter(Boolean).join(', ')}</p>
                                        )}
                                    </div>
                                    {/* Google reCAPTCHA v2 Checkbox */}
                                    <div className="mb-4">
                                        <div className="flex items-center gap-2 mb-2">
                                            <Shield className="w-5 h-5 text-gray-600 dark:text-gray-400" />
                                            <span className="text-sm text-gray-700 dark:text-gray-200">Security Verification</span>
                                            {recaptchaToken && (
                                                <CheckCircle className="w-5 h-5 text-green-600 ml-auto" />
                                            )}
                                        </div>
                                        
                                        {/* reCAPTCHA Widget - rendered explicitly via Google's script */}
                                        {recaptchaSiteKey && (
                                            <div id="recaptcha-container" className="flex justify-center"></div>
                                        )}
                                        
                                        {errors.recaptcha_token && (
                                            <InputError message={errors.recaptcha_token} />
                                        )}
                                    </div>

                                    {/* Terms & Conditions */}
                                    <div className="mb-4">
                                        <div className="flex items-start gap-2">
                                            <input
                                                type="checkbox"
                                                id="accept_terms"
                                                checked={data.accept_terms}
                                                onChange={(e) => setData('accept_terms', e.target.checked)}
                                                className="mt-1 w-4 h-4 text-blue-600 rounded border-gray-300 focus:ring-blue-500"
                                                required
                                            />
                                            <Label htmlFor="accept_terms" className="text-sm text-gray-600 dark:text-gray-400 cursor-pointer">
                                                I agree to the <button type="button" onClick={() => setShowTermsModal(true)} className="text-blue-600 dark:text-[#ABD2FA] hover:underline bg-transparent border-0 p-0 cursor-pointer">Terms &amp; Conditions</button> and acknowledge the <button type="button" onClick={() => setShowPrivacyModal(true)} className="text-blue-600 dark:text-[#ABD2FA] hover:underline bg-transparent border-0 p-0 cursor-pointer">Privacy Notice</button>.
                                            </Label>
                                        </div>
                                        {errors.accept_terms && (
                                            <InputError message={errors.accept_terms} />
                                        )}
                                    </div>

                                    {/* Register Button */}
                                    <Button
                                        type="submit"
                                        className="w-full fw-semibold text-white transition-all duration-300 hover:scale-105 hover:shadow-lg"
                                        style={{
                                            // Match the button's colour to whether it can actually be
                                            // clicked. It used to key off recaptchaToken, but the reCAPTCHA
                                            // is bypassed and submission is gated on accepting the terms —
                                            // so the button looked disabled (grey) while being clickable.
                                            backgroundColor: !processing && data.accept_terms ? (isDark ? '#1B2CC1' : '#42A5F5') : (isDark ? '#1F3277' : '#ccc'),
                                            border: 'none',
                                            borderRadius: '8px',
                                            padding: '12px',
                                        }}
                                        disabled={processing || !data.accept_terms}
                                    >
                                        {processing ? (
                                            <>
                                                <Hourglass className="w-4 h-4 mr-2 animate-spin" />
                                                Creating Account...
                                            </>
                                        ) : (
                                            <>
                                                <UserPlus className="w-4 h-4 mr-2" />
                                                Create Account
                                            </>
                                        )}
                                    </Button>
                                    </div>

                                    {stepError && (
                                        <p role="alert" className="mt-3 text-sm text-red-600 dark:text-[#FCA5A5]">{stepError}</p>
                                    )}

                                    {/* Prev / Next */}
                                    <div className="mt-4 flex items-center justify-between gap-3">
                                        <button
                                            type="button"
                                            onClick={goPrev}
                                            disabled={step === 0}
                                            className="rounded-lg border border-gray-300 px-5 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 dark:border-[#1F3277] dark:text-[#ABD2FA] dark:hover:bg-[#122463] disabled:invisible"
                                        >
                                            Prev
                                        </button>
                                        <span className="text-xs text-gray-500 dark:text-[#8FA6E0]">Step {step + 1} of {STEPS.length}</span>
                                        <button
                                            type="button"
                                            onClick={goNext}
                                            disabled={checkingContact}
                                            className={`rounded-lg bg-blue-600 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-700 dark:bg-[#1B2CC1] dark:hover:brightness-110 disabled:opacity-60 ${step === LAST_STEP ? 'invisible' : ''}`}
                                        >
                                            {checkingContact ? 'Checking…' : 'Next'}
                                        </button>
                                    </div>
                                </form>

                                {/* Login Link */}
                                <div className="text-center mt-4 animate-fadeInUp" style={{ animationDelay: '0.8s' }}>
                                    <p className="text-black dark:text-gray-300 small mb-0">
                                        Already have an account?{' '}
                                        <a 
                                            href={route('login')} 
                                            className="text-decoration-none fw-semibold transition-colors text-[#194587] hover:text-[#1440B8] dark:text-[#ABD2FA] dark:hover:text-white"
                                        >
                                            Login
                                        </a>
                                    </p>
                                </div>

                                {googleEnabled && <GoogleButton label="Continue with Google" intent="register" themed />}
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* OTP Verification Modal */}
            {showOtpModal && (
                <div className="modal fade show d-block" tabIndex={-1} style={{ backgroundColor: 'rgba(0,0,0,0.5)' }}>
                    <div className="modal-dialog modal-dialog-centered">
                        <div className="modal-content">
                            <div className="modal-header bg-info text-white">
                                <h5 className="modal-title">
                                    <Shield className="w-4 h-4 me-2" />
                                    Verify Your Email
                                </h5>
                                <button 
                                    type="button" 
                                    className="btn-close btn-close-white" 
                                    onClick={() => setShowOtpModal(false)}
                                />
                            </div>
                            <div className="modal-body">
                                <div className="text-center mb-4">
                                    <div className="mb-3">
                                        <Mail className="w-16 h-16 text-blue-600" />
                                    </div>
                                    <h6 className="fw-bold mb-3">Check Your Email</h6>
                                    <p className="text-gray-600 mb-3">
                                        We've sent a 6-digit verification code to your email address.
                                    </p>
                                    <p className="text-gray-600 mb-4">
                                        Please enter the code below to verify your account and complete registration.
                                    </p>
                                </div>
                                
                                <form onSubmit={handleOtpSubmit}>
                                    <div className="mb-3">
                                        <Label htmlFor="modalOtp" className="form-label fw-semibold text-black">
                                            Enter OTP Code
                                        </Label>
                                        <Input
                                            id="modalOtp"
                                            type="text"
                                            className="w-full text-center"
                                            style={{
                                                borderRadius: '8px',
                                                border: '1px solid #ddd',
                                                fontSize: '1.2rem',
                                                letterSpacing: '2px'
                                            }}
                                            value={otpCode}
                                            onChange={(e) => setOtpCode(e.target.value)}
                                            placeholder="000000"
                                            maxLength={6}
                                            required
                                        />
                                    </div>

                                    <Button
                                        type="submit"
                                        className="w-full fw-semibold text-white"
                                        style={{
                                            backgroundColor: '#28a745',
                                            border: 'none',
                                            borderRadius: '8px',
                                            padding: '12px'
                                        }}
                                    >
                                        <Shield className="w-4 h-4 mr-2" />
                                        Verify Email & Login
                                    </Button>
                                </form>

                                {/* Resend OTP */}
                                <div className="text-center mt-3">
                                    <small className="text-gray-600">Didn't receive the code?</small><br />
                                    <button
                                        type="button"
                                        onClick={handleResendOtp}
                                        className="btn btn-link p-0 text-blue-600 text-decoration-none"
                                    >
                                        <RotateCcw className="w-3 h-3 me-1" />
                                        Resend OTP
                                    </button>
                                </div>
                            </div>
                            <div className="modal-footer border-0">
                                <button 
                                    type="button" 
                                    className="btn btn-secondary" 
                                    onClick={() => setShowOtpModal(false)}
                                >
                                    Cancel
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Registration Success Modal */}
            {showSuccessModal && (
                <div className="modal fade show d-block" tabIndex={-1} style={{ backgroundColor: 'rgba(0,0,0,0.5)' }}>
                    <div className="modal-dialog modal-dialog-centered">
                        <div className="modal-content">
                            <div className="modal-header bg-success text-white">
                                <h5 className="modal-title">
                                    <CheckCircle className="w-4 h-4 me-2" />
                                    Registration Successful!
                                </h5>
                                <button 
                                    type="button" 
                                    className="btn-close btn-close-white" 
                                    onClick={() => setShowSuccessModal(false)}
                                />
                            </div>
                            <div className="modal-body">
                                <div className="text-center mb-4">
                                    <div className="mb-3">
                                        <Mail className="w-16 h-16 text-green-600" />
                                    </div>
                                    <h6 className="fw-bold mb-3">Please Verify Your Email</h6>
                                    <p className="text-gray-600 mb-2">
                                        Thank you for registering! We've sent a verification code to your email address.
                                    </p>
                                    <p className="text-gray-600 mb-3">
                                        Please check your inbox and enter the OTP code to verify your account before logging in.
                                    </p>
                                    <div className="alert alert-info border-0 bg-gray-100">
                                        <Info className="w-4 h-4 me-2" />
                                        <small>If you don't see the email in your inbox, please check your spam folder.</small>
                                    </div>
                                </div>
                            </div>
                            <div className="modal-footer border-0">
                                <button 
                                    type="button" 
                                    className="btn btn-secondary" 
                                    onClick={() => setShowSuccessModal(false)}
                                >
                                    I Understand
                                </button>
                                <a 
                                    href={route('otp.verify')} 
                                    className="btn btn-success"
                                >
                                    <Shield className="w-4 h-4 me-2" />
                                    Verify Email Now
                                </a>
                            </div>
                        </div>
                    </div>
                </div>
            )}
            
            {/* Terms & Conditions Modal */}
            <TermsModal 
                open={showTermsModal}
                onOpenChange={setShowTermsModal}
            />

            {/* Privacy Policy Modal */}
            <PrivacyModal 
                open={showPrivacyModal}
                onOpenChange={setShowPrivacyModal}
            />
        </div>
    );
}
