import { useEffect } from 'react';
import { CreditCard, FileText, ShieldCheck, X } from 'lucide-react';

export type PolicyTab = 'rental' | 'payment' | 'privacy';

interface PolicyModalProps {
  open: boolean;
  activeTab: PolicyTab;
  onTabChange: (tab: PolicyTab) => void;
  onClose: () => void;
  onAccept?: () => void;
  showPaymentTerms?: boolean;
}

export function PolicyModal({
  open,
  activeTab,
  onTabChange,
  onClose,
  onAccept,
  showPaymentTerms = false,
}: PolicyModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const currentTab: PolicyTab =
    !showPaymentTerms && activeTab === 'payment' ? 'rental' : activeTab;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="policy-modal-title"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4 py-6"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[85vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-[#E2E5EC] bg-white shadow-xl"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#ECEDF2] px-6 py-4">
          <div>
            <p className="text-xs font-semibold text-[#6B47E9]">VeloRent Metro Manila</p>
            <h2 id="policy-modal-title" className="font-display mt-0.5 text-lg font-extrabold text-[#1C1F26]">
              {showPaymentTerms
                ? 'Policies, Payment Terms & Privacy'
                : 'Rental Policies & Data Privacy'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close policy modal"
            className="rounded-lg p-1.5 text-[#5B606B] hover:bg-[#F4F5F7] hover:text-[#1C1F26] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Policy Tabs */}
        <div className="flex flex-wrap gap-2 border-b border-[#ECEDF2] bg-[#F8F9FB] px-6 py-2.5">
          <button
            type="button"
            onClick={() => onTabChange('rental')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              currentTab === 'rental'
                ? 'bg-[#6B47E9] text-white'
                : 'border border-[#D5D8DE] bg-white text-[#4A4F5A] hover:bg-[#F5F2FF]'
            }`}
          >
            <FileText className="h-3.5 w-3.5" />
            <span>Rental Policies</span>
          </button>
          {showPaymentTerms && (
            <button
              type="button"
              onClick={() => onTabChange('payment')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                currentTab === 'payment'
                  ? 'bg-[#6B47E9] text-white'
                  : 'border border-[#D5D8DE] bg-white text-[#4A4F5A] hover:bg-[#F5F2FF]'
              }`}
            >
              <CreditCard className="h-3.5 w-3.5" />
              <span>Payment &amp; Refund Terms</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onTabChange('privacy')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              currentTab === 'privacy'
                ? 'bg-[#6B47E9] text-white'
                : 'border border-[#D5D8DE] bg-white text-[#4A4F5A] hover:bg-[#F5F2FF]'
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>Data Privacy (RA 10173)</span>
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-6 py-5 text-sm leading-relaxed text-[#4A4F5A] space-y-4">
          {currentTab === 'rental' && (
            <>
              <p className="text-xs text-[#5B606B]">
                Applies to all car rentals booked through VeloRent across Metro Manila.
              </p>

              <section className="space-y-1">
                <h3 className="font-display text-sm font-bold text-[#1C1F26]">
                  1. Driver&apos;s License Verification
                </h3>
                <p>
                  Renters must provide accurate personal details and a valid, unexpired LTO driver&apos;s license for self-drive rentals. Car owners may check your license before handing over the keys.
                </p>
              </section>

              <section className="space-y-1">
                <h3 className="font-display text-sm font-bold text-[#1C1F26]">
                  2. Bookings &amp; Approval
                </h3>
                <p>
                  Booking dates are held while the owner reviews your payment and license. Once your payment is verified, the owner can approve your trip. Declined or cancelled bookings reopen the dates for other renters.
                </p>
              </section>

              <section className="space-y-1">
                <h3 className="font-display text-sm font-bold text-[#1C1F26]">
                  3. Pickup, Care &amp; Return
                </h3>
                <p>
                  Please pick up and return the car on time at the agreed hub in clean, safe condition. Fuel should match the pickup level, and any traffic fines, RFID tolls, or trip damages during self-drive use are covered by the renter.
                </p>
              </section>

              <section className="space-y-1">
                <h3 className="font-display text-sm font-bold text-[#1C1F26]">
                  4. Proper Use &amp; Account Rules
                </h3>
                <p>
                  Subleasing, reckless driving, unauthorized long-distance trips, or repeated late returns can result in booking cancellation or account restriction.
                </p>
              </section>
            </>
          )}

          {showPaymentTerms && currentTab === 'payment' && (
            <>
              <p className="text-xs text-[#5B606B]">
                Simple guidelines for paying, verifying receipts, and handling refunds on VeloRent.
              </p>

              <section className="space-y-1">
                <h3 className="font-display text-sm font-bold text-[#1C1F26]">
                  1. Accepted Payment Methods
                </h3>
                <p>
                  You can pay via GCash/Maya e-wallets, InstaPay/PESONet bank transfer, or card. Make sure your account name and total Peso amount match your booking summary.
                </p>
              </section>

              <section className="space-y-1">
                <h3 className="font-display text-sm font-bold text-[#1C1F26]">
                  2. Payment Proof &amp; Owner Check
                </h3>
                <p>
                  Enter your reference number and upload a clear receipt screenshot when possible. The car owner verifies your payment before confirming the reservation.
                </p>
              </section>

              <section className="space-y-1">
                <h3 className="font-display text-sm font-bold text-[#1C1F26]">
                  3. Declined Bookings &amp; Refunds
                </h3>
                <p>
                  If a paid booking or payment is declined, or a cancellation request is approved, VeloRent automatically logs a full refund record with a reference number (<span className="font-mono-num">RFND-...</span>) in My bookings and on your receipt.
                </p>
              </section>

              <section className="space-y-1">
                <h3 className="font-display text-sm font-bold text-[#1C1F26]">
                  4. Updating Rejected Payment Details
                </h3>
                <p>
                  If only your payment proof was rejected (for example, a blurry photo or wrong reference) and your booking is still open, you can submit updated payment details in My bookings.
                </p>
              </section>
            </>
          )}

          {currentTab === 'privacy' && (
            <>
              <p className="text-xs text-[#5B606B]">
                Protected under the <strong>Philippine Data Privacy Act of 2012 (Republic Act No. 10173)</strong>.
              </p>

              <section className="space-y-1">
                <h3 className="font-display text-sm font-bold text-[#1C1F26]">
                  1. Details We Collect
                </h3>
                <p>
                  When you register or book a car, we collect your name, email, contact number, LTO driver&apos;s license number and photo, and your booking and payment details.
                </p>
              </section>

              <section className="space-y-1">
                <h3 className="font-display text-sm font-bold text-[#1C1F26]">
                  2. How We Use Your Details
                </h3>
                <p>
                  We use your information only to verify your license, coordinate car pickups and drivers across Metro Manila hubs, confirm payments, prevent misuse, and keep rental records accurate.
                </p>
              </section>

              <section className="space-y-1">
                <h3 className="font-display text-sm font-bold text-[#1C1F26]">
                  3. Access &amp; Protection
                </h3>
                <p>
                  Your details are shared only with the car owner handling your booking and authorized VeloRent admins. We never sell or share your personal details or license photos with advertisers.
                </p>
              </section>

              <section className="space-y-1">
                <h3 className="font-display text-sm font-bold text-[#1C1F26]">
                  4. Your Privacy Rights
                </h3>
                <p>
                  You can view and update your profile or license details anytime on your Profile page, or ask the Super Admin to remove your account once all active bookings are finished.
                </p>
              </section>
            </>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-end gap-2.5 border-t border-[#ECEDF2] bg-[#F8F9FB] px-6 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="h-9 rounded-lg border border-[#D5D8DE] bg-white px-4 text-xs font-semibold text-[#4A4F5A] hover:bg-[#F4F5F7] cursor-pointer"
          >
            Close
          </button>
          {onAccept && (
            <button
              type="button"
              onClick={() => {
                onAccept();
                onClose();
              }}
              className="h-9 rounded-lg bg-[#6B47E9] px-4 text-xs font-semibold text-white hover:bg-[#5935D6] cursor-pointer"
            >
              I understand &amp; agree
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
