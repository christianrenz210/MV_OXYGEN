import { Clock, Facebook, Mail, MapPin, Phone } from 'lucide-react';
import { BUSINESS_CONTACT } from '@/lib/business-contact';

/**
 * The contact block that closes the Terms and the Privacy Notice: number,
 * email, address and hours, each one tappable where it can be.
 */
export function BusinessContactCard() {
    const c = BUSINESS_CONTACT;
    const row = 'flex items-start gap-3';
    const icon = 'w-4 h-4 mt-0.5 shrink-0 text-blue-600 dark:text-blue-400';
    const link = 'font-medium text-blue-600 dark:text-blue-400 hover:underline break-all';

    return (
        <div className="rounded-xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/60 dark:bg-blue-950/30 p-4 space-y-3">
            <p className="font-semibold">{c.name}</p>
            <ul className="space-y-2.5">
                <li className={row}>
                    <Phone className={icon} />
                    <span>
                        Mobile:{' '}
                        <a href={c.phoneHref} className={link}>{c.phone}</a>
                    </span>
                </li>
                <li className={row}>
                    <Mail className={icon} />
                    <span>
                        Email:{' '}
                        <a href={`mailto:${c.email}`} className={link}>{c.email}</a>
                    </span>
                </li>
                <li className={row}>
                    <Facebook className={icon} />
                    <span>
                        Facebook:{' '}
                        <a href={c.facebook} target="_blank" rel="noopener noreferrer" className={link}>
                            facebook.com/mvoxygentrading
                        </a>
                    </span>
                </li>
                <li className={row}>
                    <MapPin className={icon} />
                    <span>{c.address}</span>
                </li>
                <li className={row}>
                    <Clock className={icon} />
                    <span>Business Hours: {c.hours}</span>
                </li>
            </ul>
        </div>
    );
}

export default BusinessContactCard;
