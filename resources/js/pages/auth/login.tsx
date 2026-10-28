import { Head, useForm } from '@inertiajs/react';
import { LoaderCircle, Eye, EyeOff, ArrowLeft, AlertCircle, XCircle } from 'lucide-react';
import { FormEventHandler, useState, useEffect } from 'react';

import InputError from '@/components/input-error';
import { GoogleButton } from '@/components/google-button';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import ForgotPasswordModal from '@/components/forgot-password-modal';
import { showAlert } from '@/lib/toast';
import { ThemeToggle } from '@/components/theme-toggle';

interface LoginForm {
    email: string;
    password: string;
    remember: boolean;
    recaptcha_token?: string;
    [key: string]: string | number | boolean | Blob | File | null | undefined;
}

interface LoginProps {
    status?: string;
    canResetPassword: boolean;
    error?: string;
    recaptchaSiteKey?: string;
    googleEnabled?: boolean;
}

export default function Login({ status, canResetPassword, error, recaptchaSiteKey, googleEnabled = false }: LoginProps) {
    const { data, setData, post, processing, errors, reset } = useForm<LoginForm>({
        email: '',
        password: '',
        remember: false,
    });

    const [showPassword, setShowPassword] = useState(false);
    const [recaptchaToken, setRecaptchaToken] = useState<string>('');
    const [showForgotPassword, setShowForgotPassword] = useState(false);

    // The theme as the page shows it, so reCAPTCHA can follow a Light/Dark switch.
    const [isDark, setIsDark] = useState(() => typeof document !== 'undefined' && document.documentElement.classList.contains('dark'));
    useEffect(() => {
        const html = document.documentElement;
        const observer = new MutationObserver(() => setIsDark(html.classList.contains('dark')));
        observer.observe(html, { attributes: true, attributeFilter: ['class'] });
        return () => observer.disconnect();
    }, []);

    // reCAPTCHA cannot change theme once drawn, so it is drawn again in the
    // new one (a fresh widget, so the tick is asked for again).
    useEffect(() => {
        if (!recaptchaSiteKey) return;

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
                container.innerHTML = '';
                const slot = document.createElement('div');
                container.appendChild(slot);
                setRecaptchaToken('');
                setData('recaptcha_token', '');
                widgetId = (window as any).grecaptcha.render(slot, {
                    sitekey: recaptchaSiteKey,
                    // The widget's own dark look on the navy page, light otherwise.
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

        return () => {
            delete (window as any).onRecaptchaSuccess;
            delete (window as any).onRecaptchaExpired;
            if ((window as any).grecaptcha && widgetId !== undefined) {
                (window as any).grecaptcha.reset(widgetId);
            }
        };
    }, [recaptchaSiteKey, setData, isDark]);

    const submit: FormEventHandler = (e) => {
        e.preventDefault();

        post(route('login'), {
            onFinish: () => {
                reset('password');
                setRecaptchaToken('');
                setData('recaptcha_token', '');
            },
            onError: (errors) => {
                setRecaptchaToken('');
                setData('recaptcha_token', '');
                console.error('Login failed:', errors);
            },
        });
    };

    const togglePassword = () => {
        setShowPassword(!showPassword);
    };

    return (
        <div className="min-h-screen bg-[#F6F7F9] dark:bg-[#091540] flex items-center justify-center py-4">
            <Head title="Log in" />

            <div className="w-full max-w-6xl px-4">
                <div className="bg-white border border-[#E5E7EB] dark:bg-[#0E1D52] dark:border-[#1F3277] rounded-2xl shadow-xl overflow-hidden animate-fadeInUp" style={{ minHeight: '600px' }}>
                    <div className="flex flex-col lg:flex-row">
                        {/* Left Image Column */}
                        <div className="lg:w-1/2 relative hidden lg:block animate-fadeInUp" style={{ animationDelay: '0.2s' }}>
                            <img
                                src="/images/hero-image2.png"
                                alt="Oxygen Tanks"
                                className="w-full h-full object-cover"
                                style={{ minHeight: '600px' }}
                            />
                            {/* The brand panel's colour over the picture: #3F72B5 light, #060F30 dark. */}
                            <div className="absolute inset-0 bg-gradient-to-br from-[#3F72B5]/45 to-[#3F72B5]/10 dark:from-[#060F30]/80 dark:to-[#1B2CC1]/25" />
                        </div>

                        {/* Right Form Column */}
                        <div className="relative lg:w-1/2 flex items-center justify-center p-4 pt-16 md:p-8 md:pt-16 bg-white dark:bg-[#0E1D52]">
                            {/* Light / Dark, as on the rest of the app. */}
                            <ThemeToggle variant="pill" className="absolute top-5 right-5" />
                            <div className="w-full animate-fadeInUp" style={{ maxWidth: '350px', animationDelay: '0.4s' }}>
                                {/* Back to Home */}
                                <div className="mb-3 animate-fadeInUp" style={{ animationDelay: '0.5s' }}>
                                    <a
                                        href="/"
                                        className="flex items-center gap-2 text-[#1D5BF0] hover:text-[#1440B8] dark:text-[#ABD2FA] dark:hover:text-white transition-colors"
                                    >
                                        <ArrowLeft className="w-4 h-4" />
                                        <span>Back to Home</span>
                                    </a>
                                </div>

                                {/* Welcome Title */}
                                <div className="mb-4 animate-fadeInUp" style={{ animationDelay: '0.6s' }}>
                                    <h1
                                        className="font-bold mb-1 italic text-[#111827] dark:text-[#EAF3FE]"
                                        style={{ fontSize: '2.5rem' }}
                                    >
                                        Welcome Back!
                                    </h1>
                                </div>

                                {/* Session Status */}
                                {status && (
                                    <div className="mb-4 p-3 bg-[#EEFBF2] border border-[#C7EED3] text-[#15803D] dark:bg-[rgba(110,231,160,.07)] dark:border-[rgba(110,231,160,.25)] dark:text-[#6EE7A0] rounded-lg flex items-center gap-2 animate-fadeIn">
                                        <AlertCircle className="w-5 h-5" />
                                        {status}
                                    </div>
                                )}

                                {/* Error Message */}
                                {error && (
                                    <div className="mb-4 p-3 bg-[#FDECEC] border border-[#F7CACA] text-[#B91C1C] dark:bg-[rgba(252,165,165,.07)] dark:border-[rgba(252,165,165,.25)] dark:text-[#FCA5A5] rounded-lg flex items-center gap-2 animate-fadeIn">
                                        <XCircle className="w-5 h-5" />
                                        {error}
                                    </div>
                                )}

                                {/* Form General Errors */}
                                {errors.email && errors.password && (
                                    <div className="mb-4 p-3 bg-[#FDECEC] border border-[#F7CACA] text-[#B91C1C] dark:bg-[rgba(252,165,165,.07)] dark:border-[rgba(252,165,165,.25)] dark:text-[#FCA5A5] rounded-lg flex items-center gap-2 animate-fadeIn">
                                        <XCircle className="w-5 h-5" />
                                        Invalid email or password. Please try again.
                                    </div>
                                )}

                                <form onSubmit={submit} className="animate-fadeInUp" style={{ animationDelay: '0.7s' }}>
                                    {/* Email Address */}
                                    <div className="mb-3">
                                        <Label htmlFor="email" className="form-label font-semibold text-[#374151] dark:text-[#ABD2FA]">
                                            Email
                                        </Label>
                                        <Input
                                            id="email"
                                            type="email"
                                            className="w-full rounded-lg transition-all duration-300 border-gray-200 bg-white text-gray-900 placeholder:text-gray-500 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100 dark:placeholder:text-gray-400 focus-visible:border-[#1D5BF0] focus-visible:ring-[3px] focus-visible:ring-[#DBEAFE] dark:focus-visible:border-[#7692FF] dark:focus-visible:ring-[rgba(118,146,255,.2)]"
                                            value={data.email}
                                            onChange={(e) => setData('email', e.target.value)}
                                            required
                                            autoFocus
                                            placeholder="email@example.com"
                                        />
                                        <InputError message={errors.email} />
                                    </div>

                                    {/* Password */}
                                    <div className="mb-3">
                                        <Label htmlFor="password" className="form-label font-semibold text-[#374151] dark:text-[#ABD2FA]">
                                            Password
                                        </Label>
                                        <div className="relative">
                                            <Input
                                                id="password"
                                                type={showPassword ? 'text' : 'password'}
                                                className="w-full pr-12 rounded-lg transition-all duration-300 border-gray-200 bg-white text-gray-900 placeholder:text-gray-500 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100 dark:placeholder:text-gray-400 focus-visible:border-[#1D5BF0] focus-visible:ring-[3px] focus-visible:ring-[#DBEAFE] dark:focus-visible:border-[#7692FF] dark:focus-visible:ring-[rgba(118,146,255,.2)]"
                                                value={data.password}
                                                onChange={(e) => setData('password', e.target.value)}
                                                required
                                                placeholder="Password"
                                            />
                                            <button
                                                type="button"
                                                onClick={togglePassword}
                                                className="absolute right-0 top-0 h-full px-3 flex items-center rounded-r-lg border border-l-0 border-[#E5E7EB] bg-[#F9FAFB] text-[#6B7280] hover:text-[#111827] dark:border-[#1F3277] dark:bg-[#122463] dark:text-[#8FA6E0] dark:hover:text-white transition-colors"
                                            >
                                                {showPassword ? (
                                                    <EyeOff className="w-4 h-4" />
                                                ) : (
                                                    <Eye className="w-4 h-4" />
                                                )}
                                            </button>
                                        </div>
                                        <InputError message={errors.password} />
                                    </div>

                                    {/* Remember Me & Forgot Password */}
                                    <div className="flex justify-between items-center mb-4">
                                        <div className="flex items-center">
                                            <input
                                                type="checkbox"
                                                id="remember_me"
                                                name="remember"
                                                checked={data.remember}
                                                onChange={(e) => setData('remember', e.target.checked)}
                                                className="w-4 h-4 rounded accent-[#1D5BF0] dark:accent-[#1B2CC1]"
                                            />
                                            <label htmlFor="remember_me" className="ml-2 text-sm text-[#374151] dark:text-[#ABD2FA]">
                                                Remember Me
                                            </label>
                                        </div>
                                        {canResetPassword && (
                                            <button
                                                type="button"
                                                onClick={() => setShowForgotPassword(true)}
                                                className="text-sm font-semibold text-[#1D5BF0] hover:text-[#1440B8] dark:text-[#ABD2FA] dark:hover:text-white hover:underline"
                                            >
                                                Forgot Password?
                                            </button>
                                        )}
                                    </div>

                                    {/* reCAPTCHA */}
                                    {recaptchaSiteKey && (
                                        <div className="mb-4">
                                            {/* Dark: the widget's light border and shadow are cropped away (298 x 72 of its 304 x 78),
                                                so only its dark face shows on the navy card. */}
                                            <div className="flex justify-center">
                                                <div className={isDark ? 'h-[72px] w-[298px] overflow-hidden rounded-[3px]' : ''}>
                                                    <div id="recaptcha-container" className={isDark ? '-m-[3px]' : ''}></div>
                                                </div>
                                            </div>
                                            {errors.recaptcha_token && (
                                                <InputError message={errors.recaptcha_token} />
                                            )}
                                        </div>
                                    )}

                                    {/* Login Button */}
                                    <Button
                                        type="submit"
                                        className="w-full h-auto rounded-lg border-0 bg-[#1D5BF0] py-3 font-semibold text-white transition-all duration-300 hover:scale-105 hover:shadow-lg hover:brightness-110 dark:bg-[#1B2CC1]"
                                        disabled={processing}
                                    >
                                        {processing && <LoaderCircle className="w-4 h-4 mr-2 animate-spin" />}
                                        Login
                                    </Button>
                                    <p className="text-sm text-gray-600 dark:text-gray-400 text-center mt-3">
                                        Don't have an account?
                                        <a
                                            href={route('register')}
                                            className="text-sm text-[#1D5BF0] hover:text-[#1440B8] dark:text-[#ABD2FA] dark:hover:text-white text-center block mt-3 transition-colors"
                                        >
                                            Sign up
                                        </a>
                                    </p>

                                </form>

                                {googleEnabled && <GoogleButton themed />}
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* Forgot Password Modal */}
            <ForgotPasswordModal
                open={showForgotPassword}
                onOpenChange={setShowForgotPassword}
            />

            {/* Alert Modal */}
        </div>
    );
}
