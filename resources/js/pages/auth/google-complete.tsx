import { Head, router, useForm } from '@inertiajs/react';
import { AlertTriangle, LoaderCircle, Mail, UserCheck } from 'lucide-react';
import { FormEventHandler, useState } from 'react';
import InputError from '@/components/input-error';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import TermsModal from '@/components/terms-modal';
import PrivacyModal from '@/components/privacy-modal';
import { formatPhoneNumber, sanitizePhoneDigits, stripCountryCode } from '@/utils/phone';
import { NAME_SUFFIXES, nameOnly } from '@/lib/utils';
import { addressPartError } from '@/lib/address';

interface Props {
    email: string;
    firstName: string;
    lastName: string;
    avatar?: string | null;
    barangays?: string[];
    streetSuggestions?: Record<string, string[]>;
    /** Came from "Continue with Google" on Login, with no account yet. */
    noAccount?: boolean;
}

// The same steps as Sign up (auth/register.tsx), without Password: the
// account signs in with Google.
const STEPS = ['Your Name', 'Contact', 'Address', 'Finish'] as const;
const LAST_STEP = STEPS.length - 1;

// Which step each server-side field error belongs to, so a rejected submit
// lands the customer on the field that needs fixing.
const FIELD_STEP: Record<string, number> = {
    first_name: 0, middle_name: 0, last_name: 0, suffix: 0,
    phone: 1,
    barangay: 2, street: 2, house_no: 2,
    accept_terms: 3,
};

/**
 * First "Continue with Google": the name came from Google and can be
 * corrected, the email is Google's and is verified already. Nothing is
 * created until Terms & Privacy are accepted on the last step.
 */
export default function GoogleComplete({ email, firstName, lastName, avatar, barangays = [], streetSuggestions = {}, noAccount = false }: Props) {
    const { data, setData, post, processing, errors } = useForm({
        first_name: firstName,
        middle_name: '',
        last_name: lastName,
        suffix: '',
        phone: '',
        barangay: '',
        street: '',
        house_no: '',
        accept_terms: false as boolean,
    });
    const [showTerms, setShowTerms] = useState(false);
    const [showPrivacy, setShowPrivacy] = useState(false);

    // Every step stays mounted (only hidden), so typed values survive moving back and forth.
    const [step, setStep] = useState(0);
    const [stepError, setStepError] = useState('');
    const [checkingContact, setCheckingContact] = useState(false);

    const checkStep = (n: number): string => {
        if (n === 0) {
            if (!data.first_name.trim()) return 'Please enter your first name.';
            if (!data.last_name.trim()) return 'Please enter your last name.';
        }
        if (n === 1) {
            const digits = (data.phone || '').replace(/^\+63/, '');
            if (digits && !/^9\d{9}$/.test(digits)) return 'Phone number must be 10 digits starting with 9, or leave it blank.';
        }
        if (n === 2) {
            if (!data.barangay) return 'Please choose your barangay.';
            if (!data.street.trim()) return 'Please enter your street.';
            const addressProblem = addressPartError(data.street, 'street') || addressPartError(data.house_no, 'house');
            if (addressProblem) return addressProblem;
        }
        return '';
    };

    // Contact step: ask the server whether the number is taken, so the
    // customer hears it here rather than only after the last step.
    const phoneIsFree = async (): Promise<boolean> => {
        if (!data.phone) return true;
        setCheckingContact(true);
        try {
            const token = document.querySelector<HTMLMetaElement>('meta[name="csrf-token"]')?.content ?? '';
            const res = await fetch('/register/check-contact', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-CSRF-TOKEN': token },
                body: JSON.stringify({ phone: data.phone }),
            });
            // Throttled or offline: let them carry on; the final submit still checks.
            if (!res.ok) return true;
            const taken = (await res.json()) as { phone: string | null };
            if (taken.phone) {
                setStepError(taken.phone);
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
        if (step === 1 && !(await phoneIsFree())) return;
        setStep((n) => Math.min(n + 1, LAST_STEP));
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
        post('/auth/google/complete', {
            onError: (errs) => {
                const steps = Object.keys(errs).map((k) => FIELD_STEP[k] ?? LAST_STEP);
                if (steps.length) setStep(Math.min(...steps));
            },
        });
    };

    const cancel = () => router.delete('/auth/google/complete');

    return (
        <div className="min-h-screen bg-gradient-to-br from-blue-50 via-white to-cyan-50 flex items-center justify-center py-6">
            <Head title="Complete your account" />

            <div className="w-full max-w-lg px-4">
                <div className="bg-white rounded-3xl shadow-2xl p-6 sm:p-8">
                    <div className="text-center mb-6">
                        {avatar ? (
                            <img src={avatar} alt="" referrerPolicy="no-referrer" className="w-16 h-16 rounded-full mx-auto mb-3 shadow" />
                        ) : (
                            <div className="w-16 h-16 bg-gradient-to-br from-blue-500 to-cyan-500 rounded-full flex items-center justify-center mx-auto mb-3 shadow">
                                <UserCheck className="w-8 h-8 text-white" />
                            </div>
                        )}
                        <h1 className="text-2xl font-bold" style={{ color: '#1E88E5' }}>
                            Complete your account
                        </h1>
                        <p className="mt-1 text-sm text-gray-600">You're signing up with Google. Check your name, add your delivery address and agree to the terms to finish.</p>
                    </div>

                    {noAccount && (
                        <div role="alert" className="mb-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
                            <div className="flex items-start gap-2">
                                <AlertTriangle className="w-4 h-4 mt-0.5 flex-none" />
                                <div>
                                    <p className="font-semibold">You don't have an account yet</p>
                                    <p className="mt-0.5">
                                        No account was found for <span className="font-medium">{email}</span>. Create one below with your Google account; it only takes a moment.
                                    </p>
                                </div>
                            </div>
                        </div>
                    )}

                    <form
                        onSubmit={submit}
                        className="[&_input:not([type=checkbox])]:bg-white [&_input:not([type=checkbox])]:text-gray-900 [&_select]:bg-white [&_select]:text-gray-900"
                    >
                        <p className="mb-3 text-sm text-gray-600">
                            Fields marked <span className="text-red-600">*</span> are required.
                        </p>

                        {/* Step indicator, as on Sign up */}
                        <ol className="mb-4 flex items-center gap-2" aria-label="Registration steps">
                            {STEPS.map((label, i) => (
                                <li key={label} className="flex flex-1 flex-col items-center gap-1">
                                    <span
                                        className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold transition-colors ${
                                            i < step ? 'bg-green-500 text-white' : i === step ? 'bg-blue-600 text-white' : 'bg-gray-200 text-gray-500'
                                        }`}
                                        aria-current={i === step ? 'step' : undefined}
                                    >
                                        {i < step ? '✓' : i + 1}
                                    </span>
                                    <span className={`text-[11px] ${i === step ? 'font-semibold text-blue-700' : 'text-gray-500'}`}>{label}</span>
                                </li>
                            ))}
                        </ol>

                        {/* Step 1 — name */}
                        <div className={step === 0 ? 'space-y-3' : 'hidden'}>
                            <div>
                                <Label htmlFor="first_name" className="font-semibold text-black">
                                    First Name <span className="text-red-600">*</span>
                                </Label>
                                <Input id="first_name" value={data.first_name} onChange={(e) => setData('first_name', nameOnly(e.target.value))} autoComplete="given-name" />
                                <InputError message={errors.first_name} />
                            </div>
                            <div>
                                <Label htmlFor="middle_name" className="font-semibold text-black">
                                    Middle Name <span className="font-normal text-gray-600">(optional)</span>
                                </Label>
                                <Input id="middle_name" value={data.middle_name} onChange={(e) => setData('middle_name', nameOnly(e.target.value))} autoComplete="additional-name" />
                                <InputError message={errors.middle_name} />
                            </div>
                            <div>
                                <Label htmlFor="last_name" className="font-semibold text-black">
                                    Last Name <span className="text-red-600">*</span>
                                </Label>
                                <Input id="last_name" value={data.last_name} onChange={(e) => setData('last_name', nameOnly(e.target.value))} autoComplete="family-name" />
                                <InputError message={errors.last_name} />
                            </div>
                            <div>
                                <Label htmlFor="suffix" className="font-semibold text-black">
                                    Suffix <span className="font-normal text-gray-600">(optional)</span>
                                </Label>
                                <select
                                    id="suffix"
                                    value={data.suffix}
                                    onChange={(e) => setData('suffix', e.target.value)}
                                    className="border-input flex h-9 w-full rounded-md border bg-transparent px-3 py-1 text-base shadow-xs md:text-sm"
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

                        {/* Step 2 — contact */}
                        <div className={step === 1 ? 'space-y-3' : 'hidden'}>
                            <div>
                                <Label htmlFor="email" className="font-semibold text-black">Email</Label>
                                <div className="relative">
                                    <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                                    <Input id="email" value={email} readOnly className="pl-9 !bg-gray-100 text-gray-700" />
                                </div>
                                <p className="mt-1 text-xs text-gray-500">From your Google account, already verified.</p>
                            </div>
                            <div>
                                <Label htmlFor="phone" className="font-semibold text-black">
                                    Mobile Number <span className="font-normal text-gray-600">(optional)</span>
                                </Label>
                                <div className="relative">
                                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-medium text-gray-600">+63</span>
                                    <Input
                                        id="phone"
                                        type="tel"
                                        inputMode="numeric"
                                        maxLength={10}
                                        placeholder="9XXXXXXXXX"
                                        className="pl-12"
                                        value={stripCountryCode(data.phone)}
                                        onChange={(e) => setData('phone', formatPhoneNumber(sanitizePhoneDigits(e.target.value)))}
                                    />
                                </div>
                                <InputError message={errors.phone} />
                            </div>
                        </div>

                        {/* Step 3 — default address, so the first order needs no typing */}
                        <div className={step === 2 ? 'space-y-3' : 'hidden'}>
                            <p className="text-xs text-gray-500">Your default delivery address in General Tinio, Nueva Ecija. You can use another one on any order.</p>
                            <div>
                                <Label htmlFor="barangay" className="font-semibold text-black">
                                    Barangay <span className="text-red-600">*</span>
                                </Label>
                                <select
                                    id="barangay"
                                    value={data.barangay}
                                    onChange={(e) => setData('barangay', e.target.value)}
                                    className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm"
                                >
                                    <option value="">Select barangay</option>
                                    {barangays.map((b) => (
                                        <option key={b} value={b}>{b}</option>
                                    ))}
                                </select>
                                <InputError message={errors.barangay} />
                            </div>
                            <div>
                                <Label htmlFor="street" className="font-semibold text-black">
                                    Street <span className="text-red-600">*</span>
                                </Label>
                                <Input
                                    id="street"
                                    list="google-street-suggestions"
                                    disabled={!data.barangay}
                                    value={data.street}
                                    onChange={(e) => setData('street', e.target.value)}
                                    placeholder={data.barangay ? 'e.g., Rizal Street' : 'Choose your barangay first'}
                                />
                                <datalist id="google-street-suggestions">
                                    {(streetSuggestions[data.barangay] ?? []).map((st) => (
                                        <option key={st} value={st} />
                                    ))}
                                </datalist>
                                <InputError message={errors.street} />
                            </div>
                            <div>
                                <Label htmlFor="house_no" className="font-semibold text-black">
                                    House No. / Block / Lot <span className="font-normal text-gray-600">(optional)</span>
                                </Label>
                                <Input id="house_no" value={data.house_no} onChange={(e) => setData('house_no', e.target.value)} placeholder="e.g., Block 1 Lot 23" />
                                <InputError message={errors.house_no} />
                            </div>
                        </div>

                        {/* Step 4 — check and finish */}
                        <div className={step === LAST_STEP ? '' : 'hidden'}>
                            <div className="mb-4 rounded-lg border border-gray-200 bg-gray-50 p-3 text-sm text-gray-700">
                                <p className="font-semibold text-gray-900">
                                    {[data.first_name, data.middle_name, data.last_name, data.suffix].filter(Boolean).join(' ')}
                                </p>
                                <p>{email}</p>
                                {data.phone && <p>{data.phone}</p>}
                                {data.barangay && (
                                    <p>{[data.house_no, data.street, data.barangay, 'General Tinio, Nueva Ecija'].filter(Boolean).join(', ')}</p>
                                )}
                            </div>

                            <div className="mb-4">
                                <label className="flex items-start gap-2 text-sm text-gray-600">
                                    <input
                                        type="checkbox"
                                        className="mt-1 w-4 h-4"
                                        checked={data.accept_terms}
                                        onChange={(e) => setData('accept_terms', e.target.checked)}
                                    />
                                    <span>
                                        I agree to the{' '}
                                        <button type="button" onClick={() => setShowTerms(true)} className="text-blue-600 hover:underline">
                                            Terms &amp; Conditions
                                        </button>{' '}
                                        and acknowledge the{' '}
                                        <button type="button" onClick={() => setShowPrivacy(true)} className="text-blue-600 hover:underline">
                                            Privacy Notice
                                        </button>
                                        .
                                    </span>
                                </label>
                                <InputError message={errors.accept_terms} />
                            </div>

                            <div className="flex flex-col-reverse sm:flex-row gap-3">
                                <Button type="button" variant="outline" className="sm:flex-1" onClick={cancel} disabled={processing}>
                                    Cancel
                                </Button>
                                <Button
                                    type="submit"
                                    className="sm:flex-1 text-white"
                                    style={{ backgroundColor: !processing && data.accept_terms ? '#42A5F5' : '#ccc' }}
                                    disabled={processing || !data.accept_terms}
                                >
                                    {processing && <LoaderCircle className="w-4 h-4 mr-2 animate-spin" />}
                                    Create Account
                                </Button>
                            </div>
                        </div>

                        {stepError && (
                            <p role="alert" className="mt-3 text-sm text-red-600">{stepError}</p>
                        )}

                        {/* Prev / Next, as on Sign up */}
                        <div className="mt-4 flex items-center justify-between gap-3">
                            <button
                                type="button"
                                onClick={goPrev}
                                disabled={step === 0}
                                className="rounded-lg border border-gray-300 px-5 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:invisible"
                            >
                                Prev
                            </button>
                            <span className="text-xs text-gray-500">Step {step + 1} of {STEPS.length}</span>
                            <button
                                type="button"
                                onClick={goNext}
                                disabled={checkingContact}
                                className={`rounded-lg bg-blue-600 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60 ${step === LAST_STEP ? 'invisible' : ''}`}
                            >
                                {checkingContact ? 'Checking…' : 'Next'}
                            </button>
                        </div>

                        {/* Cancel is on the last step; before that, a way back out. */}
                        {step < LAST_STEP && (
                            <p className="mt-4 text-center text-xs text-gray-500">
                                Not you?{' '}
                                <button type="button" onClick={cancel} className="font-semibold text-blue-600 hover:underline">
                                    Cancel and go back
                                </button>
                            </p>
                        )}
                    </form>
                </div>
            </div>

            <TermsModal open={showTerms} onOpenChange={setShowTerms} />
            <PrivacyModal open={showPrivacy} onOpenChange={setShowPrivacy} />
        </div>
    );
}
