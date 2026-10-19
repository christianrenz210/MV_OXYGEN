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
    googleNoAccount?: string | null;
}

export default function Register({ status, otp_sent, otp_error, user_id, otp_code, recaptchaSiteKey, googleEnabled = false, googleNoAccount = null }: RegisterProps) {
    const [showPassword, setShowPassword] = useState(false);
    const [showConfirmPassword, setShowConfirmPassword] = useState(false);
    const [passwordStrength, setPasswordStrength] = useState(0);
    const [passwordStrengthText, setPasswordStrengthText] = useState('Enter a password');
    const [passwordStrengthColor, setPasswordStrengthColor] = useState('text-gray-600');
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
    });

    // Password requirements state
    const [requirements, setRequirements] = useState({ length: false, letters: false, number: false, mixedCase: false, special: false });

    const submit: FormEventHandler = (e) => {
        e.preventDefault();
        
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
            if (container && container.children.length > 0) return;
            (window as any).grecaptcha.ready(() => {
                widgetId = (window as any).grecaptcha.render('recaptcha-container', {
                    sitekey: recaptchaSiteKey,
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
    }, [recaptchaSiteKey, setData]);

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
        <div className="min-h-screen bg-gray-50 flex items-center justify-center py-4">
            <Head title="Register" />
            
            <div className="w-full max-w-6xl px-4">
                <div className="bg-white rounded-2xl shadow-xl overflow-hidden animate-fadeInUp" style={{ minHeight: '500px' }}>
                    <div className="flex flex-col lg:flex-row">
                        {/* Left Image Column */}
                        {/* No entrance animation here: .animate-fadeInUp starts at opacity 0, and a
                            CSS animation does not run while the element is display:none. Below lg this
                            column is hidden, so crossing the breakpoint could leave it invisible. */}
                        <div
                            className="lg:w-1/2 relative hidden lg:flex items-center justify-center"
                            style={{ background: 'linear-gradient(160deg, #EAF3FF 0%, #F7FBFF 100%)' }}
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
                        <div className="lg:w-1/2 flex items-center justify-center p-3 md:p-4 bg-white">
                            <div className="w-full animate-fadeInUp" style={{ maxWidth: '350px', animationDelay: '0.4s' }}>
                                {/* Back to Home */}
                                <div className="mb-3 animate-fadeInUp" style={{ animationDelay: '0.5s' }}>
                                    <a 
                                        href="/" 
                                        className="flex items-center gap-2 text-decoration-none transition-colors"
                                        style={{ color: '#1E88E5' }}
                                    >
                                        <ArrowLeft className="w-4 h-4" />
                                        <span>Back to Home</span>
                                    </a>
                                </div>
                                
                                {/* Welcome Title */}
                                <div className="mb-4 animate-fadeInUp" style={{ animationDelay: '0.6s' }}>
                                    <h1 
                                        className="fw-bold mb-1 italic"
                                        style={{ 
                                            fontSize: '2.5rem', 
                                            color: '#1E88E5'
                                        }}
                                    >
                                        Create your account
                                    </h1>
                                    <p className="text-gray-600 mb-0" style={{ fontSize: '0.95rem' }}>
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
                                {googleNoAccount && (
                                    <div role="alert" className="mt-3 mb-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 animate-fadeIn">
                                        <div className="flex items-start gap-2">
                                            <AlertTriangle className="w-4 h-4 mt-0.5 flex-none" />
                                            <div>
                                                <p className="font-semibold">You don't have an account yet</p>
                                                <p className="mt-0.5">
                                                    No account was found for <span className="font-medium">{googleNoAccount}</span>. Create one to continue —
                                                    it only takes a moment with your Google account.
                                                </p>
                                                <a
                                                    href="/auth/google/complete"
                                                    className="mt-2 inline-block rounded-md bg-amber-600 px-3 py-1.5 font-medium text-white hover:bg-amber-700"
                                                >
                                                    Create my account with Google
                                                </a>
                                            </div>
                                        </div>
                                    </div>
                                )}

                                {/* Session Status */}
                                {(status || otp_sent || otp_error) && (
                                    <div className={`alert ${otp_error ? 'alert-warning' : status || otp_sent ? 'alert-success' : 'alert-info'} mt-3 animate-fadeIn`} role="alert">
                                        {otp_error && <AlertTriangle className="w-4 h-4 me-2" />}
                                        {status && <CheckCircle className="w-4 h-4 me-2" />}
                                        {otp_sent && <Info className="w-4 h-4 me-2" />}
                                        {status || otp_sent || otp_error}
                                    </div>
                                )}

                                <form onSubmit={submit} className="animate-fadeInUp" style={{ animationDelay: '0.7s' }}>
                                    <p className="mb-3 text-sm text-gray-600">
                                        Fields marked <span className="text-red-600">*</span> are required.
                                    </p>
                                    {/* Name, collected in parts */}
                                    <div className="mb-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
                                        <div>
                                            <Label htmlFor="first_name" className="form-label fw-semibold text-black">
                                                First Name <span className="text-red-600">*</span>
                                            </Label>
                                            <Input
                                                id="first_name"
                                                type="text"
                                                className="w-full transition-all duration-300 focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                                                style={{ borderRadius: '8px', border: '1px solid #ddd' }}
                                                value={data.first_name}
                                                onChange={(e) => setData('first_name', capitalizeName(e.target.value))}
                                                required
                                                autoFocus
                                                autoComplete="given-name"
                                                placeholder="Juan"
                                            />
                                            <InputError message={errors.first_name} />
                                        </div>

                                        <div>
                                            <Label htmlFor="middle_name" className="form-label fw-semibold text-black">
                                                Middle Name <span className="fw-normal text-gray-600">(optional)</span>
                                            </Label>
                                            <Input
                                                id="middle_name"
                                                type="text"
                                                className="w-full transition-all duration-300 focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                                                style={{ borderRadius: '8px', border: '1px solid #ddd' }}
                                                value={data.middle_name}
                                                onChange={(e) => setData('middle_name', capitalizeName(e.target.value))}
                                                autoComplete="additional-name"
                                                placeholder="Santos"
                                            />
                                            <InputError message={errors.middle_name} />
                                        </div>

                                        <div>
                                            <Label htmlFor="last_name" className="form-label fw-semibold text-black">
                                                Last Name <span className="text-red-600">*</span>
                                            </Label>
                                            <Input
                                                id="last_name"
                                                type="text"
                                                className="w-full transition-all duration-300 focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                                                style={{ borderRadius: '8px', border: '1px solid #ddd' }}
                                                value={data.last_name}
                                                onChange={(e) => setData('last_name', capitalizeName(e.target.value))}
                                                required
                                                autoComplete="family-name"
                                                placeholder="Dela Cruz"
                                            />
                                            <InputError message={errors.last_name} />
                                        </div>

                                        <div>
                                            <Label htmlFor="suffix" className="form-label fw-semibold text-black">
                                                Suffix <span className="fw-normal text-gray-600">(optional)</span>
                                            </Label>
                                            <Input
                                                id="suffix"
                                                type="text"
                                                className="w-full transition-all duration-300 focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                                                style={{ borderRadius: '8px', border: '1px solid #ddd' }}
                                                value={data.suffix}
                                                onChange={(e) => setData('suffix', e.target.value)}
                                                autoComplete="honorific-suffix"
                                                placeholder="Jr., III"
                                            />
                                            <InputError message={errors.suffix} />
                                        </div>
                                    </div>

                                    {/* Email Address */}
                                    <div className="mb-3">
                                        <Label htmlFor="email" className="form-label fw-semibold text-black">
                                            Email Address <span className="text-red-600">*</span>
                                        </Label>
                                        <Input
                                            id="email"
                                            type="email"
                                            className="w-full transition-all duration-300 focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                                            style={{
                                                borderRadius: '8px',
                                                border: '1px solid #ddd'
                                            }}
                                            value={data.email}
                                            onChange={(e) => setData('email', e.target.value)}
                                            required
                                            placeholder="Enter your email"
                                        />
                                        <InputError message={errors.email} />
                                    </div>

                                    {/* Phone Number */}
                                    <div className="mb-3">
                                        <Label htmlFor="phone" className="form-label fw-semibold text-black">
                                            Phone Number (Optional)
                                        </Label>
                                        <div className="flex items-center gap-2">
                                            <span className="text-gray-600 text-sm font-medium">+63</span>
                                            <Input
                                                id="phone"
                                                type="tel"
                                                inputMode="numeric"
                                                maxLength={10}
                                                className="w-full transition-all duration-300 focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                                                style={{
                                                    borderRadius: '8px',
                                                    border: '1px solid #ddd'
                                                }}
                                                value={stripCountryCode(data.phone || '')}
                                                onChange={(e) => {
                                                    const digits = sanitizePhoneDigits(e.target.value);
                                                    setData('phone', formatPhoneNumber(digits));
                                                }}
                                                placeholder="9XXXXXXXXX"
                                            />
                                        </div>
                                        <InputError message={errors.phone} />
                                    </div>

                                    {/* Password */}
                                    <div className="mb-3">
                                        <Label htmlFor="password" className="form-label fw-semibold text-black">
                                            Password <span className="text-red-600">*</span>
                                        </Label>
                                        <div className="relative">
                                            <Input
                                                id="password"
                                                type={showPassword ? 'text' : 'password'}
                                                className="w-full pr-12"
                                                style={{
                                                    borderRadius: '8px',
                                                    border: '1px solid #ddd'
                                                }}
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
                                                className="absolute right-0 top-0 h-full px-3 flex items-center text-gray-500 hover:text-gray-700"
                                                style={{
                                                    borderRadius: '0 8px 8px 0',
                                                    borderTop: '1px solid #ddd',
                                                    borderRight: '1px solid #ddd',
                                                    borderBottom: '1px solid #ddd',
                                                    borderLeft: 'none',
                                                    backgroundColor: '#f8f9fa'
                                                }}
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
                                            <div className="progress mt-2" style={{ height: '12px', backgroundColor: '#e9ecef', borderRadius: '6px' }}>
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
                                            <div className="mt-2 p-3 bg-gray-100 rounded">
                                                <h6 className="fw-semibold mb-2 text-black small">Your password must have:</h6>
                                                <ul className="mb-0 ps-3 small">
                                                    <li className={requirements.length ? 'text-green-600' : 'text-black'}>
                                                        {requirements.length ? '✓ ' : ''}At least 8 characters
                                                    </li>
                                                    <li className={requirements.letters ? 'text-green-600' : 'text-black'}>
                                                        {requirements.letters ? '✓ ' : ''}At least one letter
                                                    </li>
                                                    <li className={requirements.number ? 'text-green-600' : 'text-black'}>
                                                        {requirements.number ? '✓ ' : ''}At least one number
                                                    </li>
                                                    <li className="text-black">No spaces</li>
                                                </ul>
                                                <p className="mb-0 mt-2 text-gray-600" style={{ fontSize: '0.75rem' }}>
                                                    Adding capitals, symbols or more length raises the strength rating,
                                                    but is not required.
                                                </p>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Confirm Password */}
                                    <div className="mb-4">
                                        <Label htmlFor="password_confirmation" className="form-label fw-semibold text-black">
                                            Confirm password <span className="text-red-600">*</span>
                                        </Label>
                                        <div className="relative">
                                            <Input
                                                id="password_confirmation"
                                                type={showConfirmPassword ? 'text' : 'password'}
                                                className="w-full pr-12"
                                                style={{
                                                    borderRadius: '8px',
                                                    border: passwordMatch === 'match' ? '1px solid #198754' : passwordMatch === 'nomatch' ? '1px solid #dc3545' : '1px solid #ddd'
                                                }}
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
                                                className="absolute right-0 top-0 h-full px-3 flex items-center text-gray-500 hover:text-gray-700"
                                                style={{
                                                    borderRadius: '0 8px 8px 0',
                                                    borderTop: passwordMatch === 'match' ? '1px solid #198754' : passwordMatch === 'nomatch' ? '1px solid #dc3545' : '1px solid #ddd',
                                                    borderRight: passwordMatch === 'match' ? '1px solid #198754' : passwordMatch === 'nomatch' ? '1px solid #dc3545' : '1px solid #ddd',
                                                    borderBottom: passwordMatch === 'match' ? '1px solid #198754' : passwordMatch === 'nomatch' ? '1px solid #dc3545' : '1px solid #ddd',
                                                    borderLeft: 'none',
                                                    backgroundColor: '#f8f9fa'
                                                }}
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
                                            <div className="progress" style={{ height: '4px' }}>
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
                                            <small className={`mt-1 d-block ${passwordMatch === 'match' ? 'text-green-600 fw-semibold' : passwordMatch === 'nomatch' ? 'text-red-600 fw-semibold' : 'text-gray-600'}`}>
                                                {passwordMatch === 'empty' && <><Info className="w-3 h-3 me-1" />Re-enter your password</>}
                                                {passwordMatch === 'match' && <><CheckCircle className="w-3 h-3 me-1" />Passwords match! ✓</>}
                                                {passwordMatch === 'nomatch' && <><X className="w-3 h-3 me-1" />Passwords do not match ✗</>}
                                            </small>
                                        </div>
                                    </div>

                                    {/* Google reCAPTCHA v2 Checkbox */}
                                    <div className="mb-4">
                                        <div className="flex items-center gap-2 mb-2">
                                            <Shield className="w-5 h-5 text-gray-600" />
                                            <span className="text-sm text-gray-700">Security Verification</span>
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
                                            <Label htmlFor="accept_terms" className="text-sm text-gray-600 cursor-pointer">
                                                I agree to the <button type="button" onClick={() => setShowTermsModal(true)} className="text-blue-600 hover:underline bg-transparent border-0 p-0 cursor-pointer">Terms &amp; Conditions</button> and acknowledge the <button type="button" onClick={() => setShowPrivacyModal(true)} className="text-blue-600 hover:underline bg-transparent border-0 p-0 cursor-pointer">Privacy Notice</button>.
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
                                            backgroundColor: !processing && data.accept_terms ? '#42A5F5' : '#ccc',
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
                                </form>

                                {/* Login Link */}
                                <div className="text-center mt-4 animate-fadeInUp" style={{ animationDelay: '0.8s' }}>
                                    <p className="text-gray-600 small mb-0" style={{ color: 'black' }}>
                                        Already have an account?{' '}
                                        <a 
                                            href={route('login')} 
                                            className="text-decoration-none fw-semibold transition-colors"
                                            style={{ color: '#194587' }}
                                        >
                                            Login
                                        </a>
                                    </p>
                                </div>

                                {googleEnabled && <GoogleButton label="Continue with Google" intent="register" />}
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
