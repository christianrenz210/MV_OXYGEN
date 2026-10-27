import { BusinessContactCard } from '@/components/business-contact-card';
import { BUSINESS_CONTACT } from '@/lib/business-contact';

/**
 * The Rental Terms & Conditions text itself.
 *
 * Shared by the registration modal and the standalone /terms page so the two
 * can never say different things. The deposit, deduction and VAT figures match
 * config/tanks.php; change both together.
 */
export function TermsConditionsContent() {
    return (
        <div className="space-y-5 text-sm leading-relaxed">
            <div>
                <h3 className="font-semibold text-lg mb-2">1. Acceptance of Terms</h3>
                <p>
                    These Terms & Conditions govern every rental, refill and purchase made with {BUSINESS_CONTACT.name} ("MV Oxygen",
                    "we", "us"), whether through this website, the mobile app, by phone or at our store. By creating an account or
                    placing a request, you confirm that you are at least 18 years old, that you have read and understood these
                    terms, and that you agree to be bound by them.
                </p>
            </div>

            <div>
                <h3 className="font-semibold text-lg mb-2">2. Our Services</h3>
                <p>
                    MV Oxygen rents, refills and sells medical and industrial gas cylinders — oxygen, acetylene, argon and
                    nitrogen — and delivers them to residential and commercial customers in General Tinio, Nueva Ecija and
                    nearby areas. Delivery is subject to rider availability and to your address being within our service area.
                </p>
            </div>

            <div>
                <h3 className="font-semibold text-lg mb-2">3. Your Account</h3>
                <ul className="list-disc pl-6 space-y-2">
                    <li>Give your true name, a working mobile number and a complete delivery address.</li>
                    <li>Keep your password private. You are responsible for requests made from your account.</li>
                    <li>Tell us right away if your contact details change or if you think someone else used your account.</li>
                </ul>
            </div>

            <div>
                <h3 className="font-semibold text-lg mb-2">4. Security Deposit</h3>
                <ul className="list-disc pl-6 space-y-2">
                    <li>
                        Every rented cylinder needs a refundable security deposit, from ₱3,000 to ₱7,000 depending on the tank type.
                        The amount for your tank is shown before you confirm the request.
                    </li>
                    <li>A tank is not released or dispatched until the deposit is paid.</li>
                    <li>
                        For every full 30 days the tank is with you, counted from the day it was delivered or picked up, ₱100 is
                        deducted from the deposit as a cylinder usage fee.
                    </li>
                    <li>
                        The remaining deposit is returned when the tank comes back complete and in good condition, less any
                        unpaid balance or charges for loss or damage.
                    </li>
                </ul>
            </div>

            <div>
                <h3 className="font-semibold text-lg mb-2">5. Prices and Payment</h3>
                <ul className="list-disc pl-6 space-y-2">
                    <li>Prices are in Philippine Pesos. Listed prices exclude VAT; 12% VAT is added to the gas content and the delivery fee. The security deposit is not taxed.</li>
                    <li>The price shown when you confirm a request is the price you pay for that request. Prices for new requests may change.</li>
                    <li>Payment is cash — on delivery to our rider, or at our store. Always ask for an official receipt.</li>
                    <li>With the Deposit plan, the deposit and delivery fee are paid up front and the content charge is settled as a balance. With Full Payment, everything is paid at once.</li>
                    <li>Unpaid balances must be settled before a new rental is released.</li>
                </ul>
            </div>

            <div>
                <h3 className="font-semibold text-lg mb-2">6. Delivery, Pickup and Return</h3>
                <ul className="list-disc pl-6 space-y-2">
                    <li>Someone of legal age must be present to receive the tank and sign for it.</li>
                    <li>Check the tank on arrival. Report any leak, dent or missing part to the rider before accepting it.</li>
                    <li>Return the tank on or before its due date. To keep it longer or to have it picked up, contact us before the due date.</li>
                    <li>Tanks remain the property of MV Oxygen at all times. Do not sell, lend, sublease, repaint or refill them elsewhere.</li>
                </ul>
            </div>

            <div>
                <h3 className="font-semibold text-lg mb-2">7. Loss and Damage</h3>
                <p>
                    You are responsible for the tank, its valve and its regulator from delivery until return. Repair or
                    replacement cost for any loss, theft or damage beyond normal wear may be deducted from your deposit, and any
                    amount above the deposit will be billed to you.
                </p>
            </div>

            <div>
                <h3 className="font-semibold text-lg mb-2">8. Safety</h3>
                <ul className="list-disc pl-6 space-y-2">
                    <li>Keep cylinders upright and secured so they cannot fall over.</li>
                    <li>Keep them away from heat, open flames, cigarettes, oil and grease. Never smoke near oxygen.</li>
                    <li>Store and use them in a well-ventilated area.</li>
                    <li>Do not tamper with the valve, the regulator or the markings on the tank.</li>
                    <li>If you smell gas or hear a leak, close the valve, move everyone away, open windows and call us right away.</li>
                    <li>Medical oxygen should be used only as advised by a doctor. MV Oxygen supplies the gas and does not give medical advice.</li>
                </ul>
            </div>

            <div>
                <h3 className="font-semibold text-lg mb-2">9. Cancellations and Refunds</h3>
                <p>
                    You may cancel a request free of charge before it is dispatched. Once a tank has been delivered, the
                    delivery fee is not refundable. Refunds of a deposit or of an overpayment are made in cash at our store
                    after the tank has been checked.
                </p>
            </div>

            <div>
                <h3 className="font-semibold text-lg mb-2">10. Limitation of Liability</h3>
                <p>
                    To the extent allowed by law, MV Oxygen is not liable for injury, loss or damage caused by misuse of a
                    cylinder, by not following these safety rules, or by delays outside our control such as weather, road
                    closures or supplier shortages.
                </p>
            </div>

            <div>
                <h3 className="font-semibold text-lg mb-2">11. Suspension of Service</h3>
                <p>
                    We may refuse, suspend or end service, and recover our tanks, if a customer gives false information,
                    leaves balances unpaid, does not return tanks, or uses them unsafely.
                </p>
            </div>

            <div>
                <h3 className="font-semibold text-lg mb-2">12. Privacy</h3>
                <p>
                    Your personal information is handled under our Privacy Notice and the Data Privacy Act of 2012
                    (Republic Act No. 10173).
                </p>
            </div>

            <div>
                <h3 className="font-semibold text-lg mb-2">13. Changes to These Terms</h3>
                <p>
                    We may update these terms. The updated version is posted here with its effective date, and it applies to
                    requests made after that date.
                </p>
            </div>

            <div>
                <h3 className="font-semibold text-lg mb-2">14. Governing Law</h3>
                <p>
                    These terms are governed by the laws of the Republic of the Philippines.
                </p>
                <p className="mt-2 text-gray-500 dark:text-gray-400">Effective date: May 3, 2026.</p>
            </div>

            <div>
                <h3 className="font-semibold text-lg mb-2">15. Contact Us</h3>
                <p className="mb-3">
                    For questions about these terms, your rental, a refund, or to report a leak or damaged tank, reach us at:
                </p>
                <BusinessContactCard />
            </div>
        </div>
    );
}

export default TermsConditionsContent;
