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
          <div className="rounded-xl border border-[#D8CEF9] bg-[#F6F3FF] px-3.5 py-2.5 text-xs leading-relaxed text-[#3E2A8C]">
            <strong>Beta Pilot &amp; Sandbox Preview:</strong> Checkout payments run in test/sandbox mode with no real charges. Please upload sample/test ID images when evaluating the platform.
          </div>

          {currentTab === 'rental' && (
            <>
              <p className="text-xs text-[#5B606B]">
                Applies to all Metro Manila pilot car rentals booked through VeloRent.
              </p>

              <section className="space-y-1">
                <h3 className="font-display text-sm font-bold text-[#1C1F26]">
                  1. LTO License &amp; Secondary ID Verification
                </h3>
                <p>
                  Renters must register with an unexpired LTO driver&apos;s license and upload both their license and one secondary government ID. Dealer staff verify your documents before vehicle handover can begin.
                </p>
              </section>

              <section className="space-y-1">
                <h3 className="font-display text-sm font-bold text-[#1C1F26]">
                  2. Live Availability &amp; Gateway Confirmation
                </h3>
                <p>
                  Selected dates are protected against double-booking on the server. Bookings move to confirmed only after a verified GCash or card payment webhook. Cancelled or declined bookings automatically reopen those dates.
                </p>
              </section>

              <section className="space-y-1">
                <h3 className="font-display text-sm font-bold text-[#1C1F26]">
                  3. E-Signed Agreement, Check-Out &amp; Return Check-In
                </h3>
                <p>
                  Every trip requires a timestamped e-signed rental agreement and a documented Check-Out inspection (exterior photos, fuel level, and odometer). Return the vehicle on time at the agreed hub with matching fuel; any RFID tolls, late-return fees, or new damage are logged at Check-In.
                </p>
              </section>

              <section className="space-y-1">
                <h3 className="font-display text-sm font-bold text-[#1C1F26]">
                  4. Proper Use &amp; Account Rules
                </h3>
                <p>
                  Subleasing, reckless driving, unauthorized out-of-coverage trips, or repeated late returns may result in booking cancellation or account restriction.
                </p>
              </section>
            </>
          )}

          {showPaymentTerms && currentTab === 'payment' && (
            <>
              <p className="text-xs text-[#5B606B]">
                Guidelines for GCash and card gateway checkout, official receipts, and refunds on VeloRent.
              </p>

              <section className="space-y-1">
                <h3 className="font-display text-sm font-bold text-[#1C1F26]">
                  1. Accepted Payment Methods &amp; Sandbox Mode
                </h3>
                <p>
                  Rentals are paid through our checkout gateway using GCash or credit/debit cards. During Beta Pilot / Sandbox Preview, simulated test webhooks let you complete the full booking flow with zero real charges.
                </p>
              </section>

              <section className="space-y-1">
                <h3 className="font-display text-sm font-bold text-[#1C1F26]">
                  2. Webhook Confirmation &amp; Official Receipts
                </h3>
                <p>
                  Totals are calculated strictly on the server. No booking can reach confirmed status without a signed payment webhook verification, and every verified payment generates a downloadable official receipt.
                </p>
              </section>

              <section className="space-y-1">
                <h3 className="font-display text-sm font-bold text-[#1C1F26]">
                  3. Cancellations &amp; Refunds
                </h3>
                <p>
                  If a paid booking is cancelled or declined, VeloRent logs a refund record with reference (<span className="font-mono-num">RFND-...</span>) in My bookings and on your receipt. Live gateway refunds are processed manually through the payment gateway dashboard.
                </p>
              </section>

              <section className="space-y-1">
                <h3 className="font-display text-sm font-bold text-[#1C1F26]">
                  4. Late Fees &amp; Check-In Adjustments
                </h3>
                <p>
                  Any overdue hours, missing fuel, or post-trip damage recorded by dealer staff during Check-In inspection are itemized clearly and settled directly with the partner dealer.
                </p>
              </section>
            </>
          )}

          {currentTab === 'privacy' && (
            <>
              <p className="text-xs text-[#5B606B]">
                Protected under the <strong>Philippine Data Privacy Act of 2012 (Republic Act No. 10173)</strong> · Interim Data Protection Officer: <span className="font-semibold text-[#1C1F26]">dpo@velorent.ph</span>
              </p>

              <section className="space-y-1">
                <h3 className="font-display text-sm font-bold text-[#1C1F26]">
                  1. Details &amp; IDs We Collect
                </h3>
                <p>
                  When you register or verify your driver profile, we collect your name, email, contact number, LTO driver&apos;s license details and image, one secondary government ID, e-signed rental agreements, vehicle inspections, and booking payment records. While in Sandbox Preview, please upload sample/test ID images only.
                </p>
              </section>

              <section className="space-y-1">
                <h3 className="font-display text-sm font-bold text-[#1C1F26]">
                  2. Private Encrypted Storage &amp; Access Logging
                </h3>
                <p>
                  Uploaded license and government ID images are encrypted at rest on our server vault, never stored in public storage or browser cache, and viewed only through short-lived signed links. Every access by authorized staff or yourself is recorded in an audit log.
                </p>
              </section>

              <section className="space-y-1">
                <h3 className="font-display text-sm font-bold text-[#1C1F26]">
                  3. How We Use Your Details
                </h3>
                <p>
                  We use your information strictly to verify driving eligibility before vehicle handover, generate rental agreements, coordinate pickups across Metro Manila hubs, and process verified payments. We never sell personal data.
                </p>
              </section>

              <section className="space-y-1">
                <h3 className="font-display text-sm font-bold text-[#1C1F26]">
                  4. Delete-on-Request &amp; DPO Contact
                </h3>
                <p>
                  You can update your details or permanently delete your account and stored identity documents anytime from your Profile page once active bookings are settled, or email <span className="font-semibold text-[#1C1F26]">dpo@velorent.ph</span> / <span className="font-semibold text-[#1C1F26]">support@velorent.ph</span>.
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
