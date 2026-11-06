import React, { useEffect, useRef } from 'react';
import Swal from 'sweetalert2';
import { showPrompt } from '@/lib/toast';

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
     * The one choice that still needs words. Selecting it asks for a detail
     * next, and the submitted value becomes "Other — what they typed".
     */
    otherOption?: string;
    detailPlaceholder?: string;
}

/** A SweetAlert prompt, opened and closed by `isOpen` like the pages expect. */
const PromptModal: React.FC<PromptModalProps> = ({ isOpen, onClose, onConfirm, ...prompt }) => {
    // The popup outlives renders; it must answer to the latest handlers.
    const handlers = useRef({ onClose, onConfirm });
    handlers.current = { onClose, onConfirm };

    useEffect(() => {
        if (!isOpen) return;

        let answered = false;
        let abandoned = false;

        showPrompt(prompt).then((value) => {
            answered = true;
            if (abandoned) return;
            if (value !== null) handlers.current.onConfirm(value);
            else handlers.current.onClose();
        });

        return () => {
            abandoned = true;
            // Closed from outside, or the page changed. Once answered, whatever
            // is on screen now is a newer popup and is left alone.
            if (!answered) Swal.close();
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isOpen]);

    return null;
};

export default PromptModal;
