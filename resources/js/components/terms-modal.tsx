import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { TermsConditionsContent } from '@/components/terms-conditions-content';

interface TermsModalProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
}

export default function TermsModal({ open, onOpenChange }: TermsModalProps) {
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-4xl max-h-[80vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>Rental Terms & Conditions</DialogTitle>
                    <DialogDescription>
                        Please read our terms and conditions carefully before using our services.
                    </DialogDescription>
                </DialogHeader>
                <TermsConditionsContent />
            </DialogContent>
        </Dialog>
    );
}
