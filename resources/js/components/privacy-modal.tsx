import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { PrivacyNoticeContent } from '@/components/privacy-notice-content';

interface PrivacyModalProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
}

export default function PrivacyModal({ open, onOpenChange }: PrivacyModalProps) {
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-4xl max-h-[80vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>Privacy Policy</DialogTitle>
                    <DialogDescription>
                        Learn how we collect, use, and protect your information.
                    </DialogDescription>
                </DialogHeader>
                <PrivacyNoticeContent />
            </DialogContent>
        </Dialog>
    );
}
