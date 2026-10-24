import { Head, useForm, router } from '@inertiajs/react';
import { LoaderCircle, Shield, Mail, ArrowLeft, RotateCcw, X, CheckCircle, Clock, CheckSquare } from 'lucide-react';
import { FormEventHandler, useState, useEffect } from 'react';

import InputError from '@/components/input-error';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

interface EmailVerificationOtpProps {
    user_id?: string;
    status?: string;
    otp_sent?: string;
    otp_error?: string;
    test_otp_code?: string;
    verified?: boolean;
    /** A sign-up waiting for this code: the account is created once it is entered. */
    registering?: boolean;
    email?: string | null;
}

export default function EmailVerificationOtp({ user_id, status, otp_sent, otp_error, test_otp_code, verified, registering = false, email = null, expiryMinutes = 15, resendCooldownSeconds = 60 }: EmailVerificationOtpProps & { expiryMinutes?: number; resendCooldownSeconds?: number }) {
    const { data, setData, post, processing, errors, reset } = useForm({
        otp: '',
        user_id: user_id || '',
    });

    // Update user_id if it comes from session after login redirect
    useEffect(() => {
        if (user_id && !data.user_id) {
            setData('user_id', user_id);
        }
    }, [user_id]);

    const [showSuccessModal, setShowSuccessModal] = useState(false);
    const [testOtpCode, setTestOtpCode] = useState(test_otp_code || '');

    useEffect(() => {
        if (test_otp_code) {
            setTestOtpCode(test_otp_code);
        }
    }, [test_otp_code]);

    useEffect(() => {
        if (verified) {
            setShowSuccessModal(true);
        }
    }, [verified]);

    const submit: FormEventHandler = (e) => {
        e.preventDefault();
        post(route('otp.verify'), {
            onSuccess: (page) => {
                // Check if verification was successful
                if (page.props.verified) {
                    setShowSuccessModal(true);
                }
            },
            onError: (errors) => {
                console.error('OTP verification failed:', errors);
            },
        });
    };

    // Mirrors the server-side rate limit on otp/resend, so the button cannot be
    // pressed faster than a new code can actually be issued.
    const [resendIn, setResendIn] = useState(resendCooldownSeconds);

    useEffect(() => {
        if (resendIn <= 0) return;
        const timer = setInterval(() => setResendIn((n) => (n > 0 ? n - 1 : 0)), 1000);
        return () => clearInterval(timer);
    }, [resendIn]);

    // A made-up address (e.g. a Gmail that does not exist) bounces the code.
    // SendGrid reports it within seconds; ask until then so the person learns
    // here, not after waiting for a code that will never come.
    const [bounceMessage, setBounceMessage] = useState<string | null>(null);
    useEffect(() => {
        if ((!data.user_id && !registering) || verified) return;
        let tries = 0;
        let stopped = false;
        const check = async () => {
            tries += 1;
            try {
                const query = data.user_id ? `?user_id=${encodeURIComponent(data.user_id)}` : '';
                const res = await fetch(`/register/email-status${query}`, { headers: { Accept: 'application/json' } });
                if (res.ok) {
                    const status = (await res.json()) as { bounced: boolean; message: string | null };
                    if (status.bounced && !stopped) {
                        setBounceMessage(status.message);
                        stopped = true;
                    }
                }
            } catch {
                // Offline for a moment: the next tick tries again.
            }
            // Every 5 s for 3 minutes; bounces arrive well inside that.
            if (!stopped && tries >= 36) stopped = true;
        };
        check();
        const timer = setInterval(() => !stopped && check(), 5000);
        return () => {
            stopped = true;
            clearInterval(timer);
        };
    }, [data.user_id, registering, verified]);

    const handleResendOtp = () => {
        if (resendIn > 0) return;
        setResendIn(resendCooldownSeconds);
        post(route('otp.resend'), {
            onSuccess: (page) => {
                if (page.props.otp_code) {
                    setTestOtpCode(page.props.otp_code || '');
                }
            },
            onError: (errors) => {
                console.error('Failed to resend OTP:', errors);
            },
        });
    };

    return (
        <div className="min-h-screen bg-gradient-to-br from-blue-50 via-white to-cyan-50 flex items-center justify-center py-4">
            <Head title="Email Verification" />
            
            <div className="w-full max-w-lg px-4">
                <div className="bg-white rounded-3xl shadow-2xl p-8 relative overflow-hidden">
                    {/* Background Pattern */}
                    <div className="absolute top-0 right-0 w-32 h-32 bg-gradient-to-br from-blue-100 to-cyan-100 rounded-full -mr-16 -mt-16 opacity-50"></div>
                    <div className="absolute bottom-0 left-0 w-24 h-24 bg-gradient-to-tr from-green-100 to-blue-100 rounded-full -ml-12 -mb-12 opacity-50"></div>
                    {/* Back to Home */}
                    <div className="mb-6 relative z-10">
                        <a 
                            href="/" 
                            className="flex items-center gap-2 text-decoration-none hover:text-blue-600 transition-colors"
                            style={{ color: '#1E88E5' }}
                        >
                            <ArrowLeft className="w-4 h-4" />
                            <span className="font-medium">Back to Home</span>
                        </a>
                    </div>
                    
                    {/* Header */}
                    <div className="text-center mb-8 relative z-10">
                        <div className="mb-6">
                            <div className="w-20 h-20 bg-gradient-to-br from-blue-500 to-cyan-500 rounded-full flex items-center justify-center mx-auto shadow-lg">
                                <Mail className="w-10 h-10 text-white" />
                            </div>
                        </div>
                        <h1 
                            className="fw-bold mb-3"
                            style={{ 
                                fontSize: '2.5rem', 
                                color: '#1E88E5',
                                background: 'linear-gradient(135deg, #1E88E5, #42A5F5)',
                                WebkitBackgroundClip: 'text',
                                WebkitTextFillColor: 'transparent',
                                backgroundClip: 'text'
                            }}
                        >
                            Verify Your Email
                        </h1>
                        <p className="text-gray-600 text-lg mb-2">
                            Enter the 6-digit verification code
                        </p>
                        {email && (
                            <p className="text-sm text-gray-600 mb-2">
                                Sent to <span className="font-semibold text-gray-800">{email}</span>
                            </p>
                        )}
                        {registering && (
                            <p className="text-xs text-gray-500 mb-2">Your account is created as soon as you enter the code.</p>
                        )}
                        <div className="flex items-center justify-center gap-2 text-sm text-gray-500">
                            <Clock className="w-4 h-4" />
                            <span>Code expires in {expiryMinutes} minutes</span>
                        </div>
                    </div>

                    {/* Test OTP Code Alert */}
                    {testOtpCode && (
                        <div className="bg-gradient-to-r from-amber-50 to-yellow-50 border border-amber-200 rounded-2xl p-4 mb-6 relative z-10" role="alert">
                            <div className="flex items-start gap-3">
                                <div className="bg-amber-100 rounded-full p-2 flex-shrink-0">
                                    <Shield className="w-5 h-5 text-amber-600" />
                                </div>
                                <div className="flex-1">
                                    <h4 className="font-semibold text-amber-800 mb-1">Development Mode</h4>
                                    <p className="text-amber-700 text-sm mb-2">
                                        Your OTP code is: <span className="font-mono font-bold text-lg bg-amber-100 px-3 py-1 rounded">{testOtpCode}</span>
                                    </p>
                                    <p className="text-amber-600 text-xs">
                                        Use this code to verify your account for testing purposes.
                                    </p>
                                </div>
                                <button 
                                    type="button" 
                                    className="text-amber-400 hover:text-amber-600 transition-colors"
                                    onClick={() => setTestOtpCode('')}
                                >
                                    <X className="w-4 h-4" />
                                </button>
                            </div>
                        </div>
                    )}

                    {/* Session Status */}
                    {(status || otp_sent || otp_error) && (
                        <div className={`rounded-2xl p-4 mb-6 relative z-10 ${
                            otp_error 
                                ? 'bg-red-50 border border-red-200 text-red-800' 
                                : status || otp_sent 
                                    ? 'bg-green-50 border border-green-200 text-green-800'
                                    : 'bg-blue-50 border border-blue-200 text-blue-800'
                        }`} role="alert">
                            <div className="flex items-center gap-3">
                                {otp_error && <X className="w-5 h-5 flex-shrink-0" />}
                                {status && <CheckCircle className="w-5 h-5 flex-shrink-0" />}
                                {otp_sent && <Mail className="w-5 h-5 flex-shrink-0" />}
                                <div>
                                    <span className="text-sm font-medium">{status || otp_sent || otp_error}</span>
                                    {(status || otp_sent) && (
                                        <p className="text-xs mt-1">
                                            If you do not see the OTP in your inbox, please check your Spam or Junk folder.
                                        </p>
                                    )}
                                </div>
                            </div>
                        </div>
                    )}

                    {bounceMessage && (
                        <div className="rounded-2xl p-4 mb-6 relative z-10 bg-red-50 border border-red-300 text-red-800" role="alert">
                            <div className="flex items-start gap-3">
                                <X className="w-5 h-5 flex-shrink-0 mt-0.5" />
                                <div>
                                    <p className="text-sm font-semibold">We couldn't deliver your code</p>
                                    <p className="text-sm mt-1">{bounceMessage}</p>
                                    <a href="/register" className="mt-3 inline-block rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700">
                                        Register again
                                    </a>
                                </div>
                            </div>
                        </div>
                    )}

                    <form onSubmit={submit} className={`relative z-10 ${bounceMessage ? 'pointer-events-none opacity-50' : ''}`} aria-disabled={!!bounceMessage}>
                        <input type="hidden" name="user_id" value={data.user_id} />
                        
                        {/* OTP Code */}
                        <div className="mb-6">
                            <Label htmlFor="otp" className="form-label fw-semibold text-gray-800 text-lg mb-3 block">
                                Enter Verification Code
                            </Label>
                            <div className="relative">
                                <Input
                                    id="otp"
                                    type="text"
                                    className="w-full text-center text-2xl font-mono font-bold py-4 px-6 bg-gray-50 border-2 border-gray-200 rounded-2xl focus:border-blue-500 focus:bg-white transition-all duration-200"
                                    style={{
                                        letterSpacing: '8px',
                                        boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06)'
                                    }}
                                    value={data.otp}
                                    onChange={(e) => {
                                        // Only allow numbers
                                        const value = e.target.value.replace(/\D/g, '');
                                        setData('otp', value);
                                    }}
                                    placeholder="000000"
                                    maxLength={6}
                                    required
                                    autoFocus
                                />
                                <div className="absolute inset-y-0 left-4 flex items-center pointer-events-none">
                                    <Shield className="w-5 h-5 text-gray-400" />
                                </div>
                            </div>
                            <InputError message={errors.otp} className="mt-2" />
                            <div className="mt-3 flex items-center justify-center gap-2 text-sm text-gray-500">
                                <CheckSquare className="w-4 h-4" />
                                <span>Check your email for the 6-digit code</span>
                            </div>
                        </div>

                        {/* Verify Button */}
                        <Button
                            type="submit"
                            className="w-full fw-semibold text-white mb-6 py-4 text-lg"
                            style={{
                                background: 'linear-gradient(135deg, #28a745, #20c997)',
                                border: 'none',
                                borderRadius: '12px',
                                boxShadow: '0 10px 25px -5px rgba(40, 167, 69, 0.25), 0 10px 10px -5px rgba(0, 0, 0, 0.04)',
                                transition: 'all 0.3s ease',
                                cursor: processing ? 'not-allowed' : 'pointer'
                            }}
                            disabled={processing}
                        >
                            {processing ? (
                                <>
                                    <LoaderCircle className="w-5 h-5 mr-2 animate-spin" />
                                    Verifying...
                                </>
                            ) : (
                                <>
                                    <Shield className="w-5 h-5 mr-2" />
                                    Verify Email & Continue
                                </>
                            )}
                        </Button>
                    </form>

                    {/* Resend OTP */}
                    <div className="text-center relative z-10">
                        <div className="text-gray-600 mb-2">
                            <small className="text-gray-500">Didn't receive the code?</small>
                        </div>
                        <button
                            type="button"
                            onClick={handleResendOtp}
                            disabled={resendIn > 0}
                            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg transition-all duration-200 font-medium ${
                                resendIn > 0
                                    ? 'text-gray-400 cursor-not-allowed'
                                    : 'text-blue-600 hover:text-blue-700 hover:bg-blue-50'
                            }`}
                        >
                            <RotateCcw className="w-4 h-4" />
                            {resendIn > 0 ? `Resend Code in ${resendIn}s` : 'Resend Code'}
                        </button>
                    </div>
                </div>
            </div>

            {/* Success Modal */}
            {showSuccessModal && (
                <div className="fixed inset-0 flex items-center justify-center z-50 p-4" style={{ backgroundColor: 'rgba(0,0,0,0.6)' }}>
                    <div className="bg-white rounded-3xl shadow-2xl max-w-md w-full p-8 relative">
                        <button 
                            type="button" 
                            className="absolute top-4 right-4 text-gray-400 hover:text-gray-600 transition-colors"
                            onClick={() => setShowSuccessModal(false)}
                        >
                            <X className="w-5 h-5" />
                        </button>
                        
                        <div className="text-center">
                            <div className="w-20 h-20 bg-gradient-to-br from-green-400 to-emerald-500 rounded-full flex items-center justify-center mx-auto mb-6">
                                <CheckCircle className="w-10 h-10 text-white" />
                            </div>
                            <h3 className="text-2xl font-bold text-gray-800 mb-3">
                                Email Verified!
                            </h3>
                            <p className="text-gray-600 mb-6">
                                Your email has been verified successfully. You can now access your dashboard.
                            </p>
                            <Button
                                type="button"
                                className="w-full py-3 text-lg"
                                style={{
                                    background: 'linear-gradient(135deg, #1E88E5, #42A5F5)',
                                    border: 'none',
                                    borderRadius: '12px',
                                    boxShadow: '0 10px 25px -5px rgba(30, 136, 229, 0.25)'
                                }}
                                onClick={() => router.visit(route('dashboard'))}
                            >
                                Go to Dashboard
                            </Button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
