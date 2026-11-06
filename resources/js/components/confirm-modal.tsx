import React, { useEffect, useRef } from 'react';
import Swal from 'sweetalert2';
import { showConfirm } from '@/lib/toast';

interface ConfirmModalProps {
    isOpen: boolean;
    onClose: () => void;
    onConfirm: () => void;
    title: string;
    message: string;
    confirmText?: string;
    cancelText?: string;
    type?: 'warning' | 'danger' | 'info';
}

/** A SweetAlert confirm, opened and closed by `isOpen` like the pages expect. */
const ConfirmModal: React.FC<ConfirmModalProps> = ({ isOpen, onClose, onConfirm, title, message, confirmText, cancelText, type }) => {
    // The popup outlives renders; it must answer to the latest handlers.
    const handlers = useRef({ onClose, onConfirm });
    handlers.current = { onClose, onConfirm };

    useEffect(() => {
        if (!isOpen) return;

        let answered = false;
        let abandoned = false;

        showConfirm({ title, message, confirmText, cancelText, type }).then((confirmed) => {
            answered = true;
            if (abandoned) return;
            if (confirmed) handlers.current.onConfirm();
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

export default ConfirmModal;
