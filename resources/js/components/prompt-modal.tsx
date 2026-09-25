import React, { useState, useEffect } from 'react';

interface PromptModalProps {
    isOpen: boolean;
    onClose: () => void;
    onConfirm: (value: string) => void;
    title: string;
    message: string;
    placeholder?: string;
    defaultValue?: string;
    confirmText?: string;
    cancelText?: string;
    type?: 'info' | 'warning' | 'danger';
    /**
     * Turns the free-text box into a reason picker. Leave it out and the
     * modal behaves exactly as before — a plain textarea.
     *
     * Picking from a fixed list keeps the audit log worth reading: a
     * cancellation reason typed freehand can be blank, a typo, or "asdf",
     * none of which answer "why was this request cancelled?" later.
     */
    options?: string[];
    /**
     * The one choice that still needs words. Selecting it reveals a detail
     * box, and the submitted value becomes "Other — what they typed".
     */
    otherOption?: string;
    detailPlaceholder?: string;
}

const PromptModal: React.FC<PromptModalProps> = ({
    isOpen,
    onClose,
    onConfirm,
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
}) => {
    const [inputValue, setInputValue] = useState(defaultValue);
    const [detailValue, setDetailValue] = useState('');

    const usesOptions = Array.isArray(options) && options.length > 0;
    const needsDetail = usesOptions && inputValue === otherOption;

    useEffect(() => {
        if (isOpen) {
            setInputValue(defaultValue);
            setDetailValue('');
        }
    }, [isOpen, defaultValue]);

    if (!isOpen) return null;

    const getIcon = () => {
        switch (type) {
            case 'danger':
                return (
                    <div className="w-16 h-16 bg-red-100 dark:bg-red-900/40 rounded-full flex items-center justify-center mx-auto mb-4">
                        <svg className="w-8 h-8 text-red-600 dark:text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                        </svg>
                    </div>
                );
            case 'warning':
                return (
                    <div className="w-16 h-16 bg-yellow-100 dark:bg-yellow-900/40 rounded-full flex items-center justify-center mx-auto mb-4">
                        <svg className="w-8 h-8 text-yellow-600 dark:text-yellow-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                        </svg>
                    </div>
                );
            default:
                return (
                    <div className="w-16 h-16 bg-blue-100 dark:bg-blue-900/40 rounded-full flex items-center justify-center mx-auto mb-4">
                        <svg className="w-8 h-8 text-blue-600 dark:text-blue-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                        </svg>
                    </div>
                );
        }
    };

    const getTitleColor = () => {
        switch (type) {
            case 'danger': return 'text-red-800 dark:text-red-300';
            case 'warning': return 'text-yellow-800 dark:text-yellow-300';
            default: return 'text-blue-800 dark:text-blue-300';
        }
    };

    const getConfirmButtonClass = () => {
        switch (type) {
            case 'danger': return 'bg-red-600 hover:bg-red-700';
            case 'warning': return 'bg-yellow-600 hover:bg-yellow-700';
            default: return 'bg-blue-600 hover:bg-blue-700';
        }
    };

    const canSubmit = inputValue.trim() !== '' && (!needsDetail || detailValue.trim() !== '');

    const handleSubmit = () => {
        if (!canSubmit) return;

        // "Other" on its own says nothing, so the note replaces it.
        const value = needsDetail
            ? `${otherOption} — ${detailValue.trim()}`
            : inputValue.trim();

        onConfirm(value);
        setInputValue('');
        setDetailValue('');
    };

    const fieldClass = 'w-full px-3 py-2 border border-gray-300 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500';

    return (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-[9999] p-4" style={{ pointerEvents: 'none' }}>
            <div className="bg-white dark:bg-gray-800 rounded-xl shadow-2xl p-6 w-full max-w-md animate-fadeIn relative z-[10000]" style={{ pointerEvents: 'auto' }}>
                {getIcon()}
                <h3 className={`text-2xl font-bold mb-2 ${getTitleColor()}`}>{title}</h3>
                <p className="text-gray-600 dark:text-gray-300 mb-4">{message}</p>

                <div className="mb-4 space-y-3">
                    {usesOptions ? (
                        <>
                            <select
                                value={inputValue}
                                onChange={(e) => setInputValue(e.target.value)}
                                className={fieldClass}
                                autoFocus
                            >
                                <option value="">{placeholder}</option>
                                {options!.map((option) => (
                                    <option key={option} value={option}>
                                        {option}
                                    </option>
                                ))}
                            </select>

                            {needsDetail && (
                                <input
                                    type="text"
                                    value={detailValue}
                                    onChange={(e) => setDetailValue(e.target.value)}
                                    placeholder={detailPlaceholder}
                                    maxLength={200}
                                    className={fieldClass}
                                />
                            )}
                        </>
                    ) : (
                        <textarea
                            value={inputValue}
                            onChange={(e) => setInputValue(e.target.value)}
                            placeholder={placeholder}
                            rows={3}
                            className={`${fieldClass} resize-none`}
                            autoFocus
                        />
                    )}
                </div>

                <div className="flex gap-3">
                    <button
                        type="button"
                        onClick={() => {
                            onClose();
                            setInputValue('');
                            setDetailValue('');
                        }}
                        className="flex-1 px-4 py-2 bg-gray-200 dark:bg-gray-700 text-gray-800 dark:text-gray-100 rounded-lg hover:bg-gray-300 dark:hover:bg-gray-600 transition-colors font-medium cursor-pointer"
                    >
                        {cancelText}
                    </button>
                    <button
                        type="button"
                        onClick={handleSubmit}
                        disabled={!canSubmit}
                        className={`flex-1 px-4 py-2 text-white rounded-lg transition-colors font-medium ${getConfirmButtonClass()} disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer`}
                    >
                        {confirmText}
                    </button>
                </div>
            </div>
        </div>
    );
};

export default PromptModal;
