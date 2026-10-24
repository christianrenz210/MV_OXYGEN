import { Head, router, useForm } from '@inertiajs/react';
import { LoaderCircle, Mail, UserCheck } from 'lucide-react';
import { FormEventHandler, useState } from 'react';
import InputError from '@/components/input-error';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import TermsModal from '@/components/terms-modal';
import PrivacyModal from '@/components/privacy-modal';
import { formatPhoneNumber, sanitizePhoneDigits, stripCountryCode } from '@/utils/phone';
import { NAME_SUFFIXES, nameOnly } from '@/lib/utils';

interface Props {
    email: string;
    firstName: string;
    lastName: string;
    avatar?: string | null;
    barangays?: string[];
    streetSuggestions?: Record<string, string[]>;
}

/**
 * First "Continue with Google": the name came from Google and can be
 * corrected, the email is Google's and is verified already. Nothing is
 * created until Terms & Privacy are accepted.
 */
export default function GoogleComplete({ email, firstName, lastName, avatar, barangays = [], streetSuggestions = {} }: Props) {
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

    const submit: FormEventHandler = (e) => {
        e.preventDefault();
        post('/auth/google/complete');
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

                    <form onSubmit={submit} className="space-y-4">
                        <div>
                            <Label htmlFor="email" className="font-semibold text-black">Email</Label>
                            <div className="relative">
                                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                                <Input id="email" value={email} readOnly className="pl-9 bg-gray-100 text-gray-700" />
                            </div>
                            <p className="mt-1 text-xs text-gray-500">From your Google account, already verified.</p>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                                <Label htmlFor="first_name" className="font-semibold text-black">First Name *</Label>
                                <Input id="first_name" value={data.first_name} onChange={(e) => setData('first_name', nameOnly(e.target.value))} required />
                                <InputError message={errors.first_name} />
                            </div>
                            <div>
                                <Label htmlFor="middle_name" className="font-semibold text-black">Middle Name</Label>
                                <Input id="middle_name" value={data.middle_name} onChange={(e) => setData('middle_name', nameOnly(e.target.value))} />
                                <InputError message={errors.middle_name} />
                            </div>
                            <div>
                                <Label htmlFor="last_name" className="font-semibold text-black">Last Name *</Label>
                                <Input id="last_name" value={data.last_name} onChange={(e) => setData('last_name', nameOnly(e.target.value))} required />
                                <InputError message={errors.last_name} />
                            </div>
                            <div>
                                <Label htmlFor="suffix" className="font-semibold text-black">Suffix</Label>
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

                        <div>
                            <Label htmlFor="phone" className="font-semibold text-black">Mobile Number (optional)</Label>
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

                        {/* The default delivery address, so the first order needs no typing. */}
                        <div className="rounded-xl border border-gray-200 p-3">
                            <p className="text-sm font-semibold text-black">Delivery Address</p>
                            <p className="mb-2 text-xs text-gray-500">Your default address in General Tinio, Nueva Ecija. You can use another one on any order.</p>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                    <Label htmlFor="barangay" className="font-semibold text-black">Barangay *</Label>
                                    <select
                                        id="barangay"
                                        required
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
                                    <Label htmlFor="street" className="font-semibold text-black">Street *</Label>
                                    <Input
                                        id="street"
                                        required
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
                                <div className="sm:col-span-2">
                                    <Label htmlFor="house_no" className="font-semibold text-black">House No. / Block / Lot</Label>
                                    <Input id="house_no" value={data.house_no} onChange={(e) => setData('house_no', e.target.value)} placeholder="e.g., Block 1 Lot 23" />
                                    <InputError message={errors.house_no} />
                                </div>
                            </div>
                        </div>

                        <div>
                            <label className="flex items-start gap-2 text-sm text-gray-700">
                                <input
                                    type="checkbox"
                                    className="mt-0.5"
                                    checked={data.accept_terms}
                                    onChange={(e) => setData('accept_terms', e.target.checked)}
                                />
                                <span>
                                    I agree to the{' '}
                                    <button type="button" onClick={() => setShowTerms(true)} className="text-blue-600 underline">
                                        Terms & Conditions
                                    </button>{' '}
                                    and{' '}
                                    <button type="button" onClick={() => setShowPrivacy(true)} className="text-blue-600 underline">
                                        Privacy Notice
                                    </button>
                                </span>
                            </label>
                            <InputError message={errors.accept_terms} />
                        </div>

                        <div className="flex flex-col-reverse sm:flex-row gap-3 pt-2">
                            <Button type="button" variant="outline" className="sm:flex-1" onClick={cancel} disabled={processing}>
                                Cancel
                            </Button>
                            <Button type="submit" className="sm:flex-1 text-white" style={{ backgroundColor: '#42A5F5' }} disabled={processing || !data.accept_terms}>
                                {processing && <LoaderCircle className="w-4 h-4 mr-2 animate-spin" />}
                                Create Account
                            </Button>
                        </div>
                    </form>
                </div>
            </div>

            <TermsModal open={showTerms} onOpenChange={setShowTerms} />
            <PrivacyModal open={showPrivacy} onOpenChange={setShowPrivacy} />
        </div>
    );
}
