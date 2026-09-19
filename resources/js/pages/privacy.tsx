import { Head, Link } from '@inertiajs/react';
import { ArrowLeft } from 'lucide-react';
import { PrivacyNoticeContent } from '@/components/privacy-notice-content';

/**
 * The Privacy Notice as a real page.
 *
 * Registration shows the same text in a modal so the form is not lost, but a
 * notice also has to be linkable — from the footer, from an email, or on its
 * own. Both render PrivacyNoticeContent, so they cannot diverge.
 */
export default function Privacy() {
    return (
        <>
            <Head title="Privacy Notice" />

            <div className="min-h-screen bg-gray-50 dark:bg-[#0a0a0a] py-10 px-6">
                <div className="max-w-3xl mx-auto">
                    <Link
                        href="/"
                        className="inline-flex items-center gap-2 text-sm font-medium text-blue-600 dark:text-blue-400 hover:underline mb-6"
                    >
                        <ArrowLeft className="w-4 h-4" />
                        Back to Home
                    </Link>

                    <div className="rounded-2xl bg-white dark:bg-gray-900 shadow-sm border border-gray-200 dark:border-gray-800 p-6 sm:p-10">
                        <h1 className="text-3xl font-bold text-gray-900 dark:text-gray-100 mb-2">
                            Privacy Notice
                        </h1>
                        <p className="text-gray-500 dark:text-gray-400 mb-8">
                            How MV Oxygen Trading collects, uses, and protects your information.
                        </p>

                        <div className="text-gray-700 dark:text-gray-300">
                            <PrivacyNoticeContent />
                        </div>
                    </div>
                </div>
            </div>
        </>
    );
}
