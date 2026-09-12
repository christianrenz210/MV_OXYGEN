import { Toaster as Sonner, ToasterProps } from 'sonner';

const Toaster = ({ ...props }: ToasterProps) => {
    return (
        <Sonner
            theme="system"
            className="toaster group"
            position="top-right"
            richColors
            closeButton
            toastOptions={{
                classNames: {
                    toast: 'group toast group-[.toaster]:shadow-lg group-[.toaster]:rounded-lg',
                },
            }}
            {...props}
        />
    );
};

export { Toaster };
