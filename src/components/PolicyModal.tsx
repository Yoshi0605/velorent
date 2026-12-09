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
                Effective for all peer-to-peer and car owner reservations managed through VeloRent across Metro Manila.
              </p>

              <section className="space-y-1">
                <h3 className="font-display text-sm font-bold text-[#1C1F26]">
                  1. Eligibility &amp; LTO License Verification
                </h3>
                <p>
                  Renters must register with truthful personal details and a valid, unexpired LTO driver&apos;s license for self-drive bookings. Car owners and administrators reserve the right to verify license authenticity before releasing keys.
                </p>
              </section>

              <section className="space-y-1">
                <h3 className="font-display text-sm font-bold text-[#1C1F26]">
                  2. Reservations &amp; Confirmation
                </h3>
                <p>
                  Submitted bookings are held pending car owner review and payment verification at checkout. Unverified or declined requests are released so dates remain open for other renters.
                </p>
              </section>

              <section className="space-y-1">
                <h3 className="font-display text-sm font-bold text-[#1C1F26]">
                  3. Pickup, Vehicle Care &amp; On-Time Return
                </h3>
                <p>
                  Vehicles must be picked up and returned at the agreed Metro Manila hub and schedule in clean, roadworthy condition. Fuel levels should match pickup inspection, and any traffic citations, RFID tolls, or damages during self-drive trips are the renter&apos;s responsibility.
                </p>
              </section>

              <section className="space-y-1">
                <h3 className="font-display text-sm font-bold text-[#1C1F26]">
                  4. Prohibited Use &amp; Account Restrictions
                </h3>
                <p>
                  Subleasing, unauthorized out-of-region use, reckless driving, or repeated late returns may lead to booking cancellation and account suspension by VeloRent administrators.
                </p>
              </section>
            </>
          )}

          {showPaymentTerms && currentTab === 'payment' && (
            <>
              <p className="text-xs text-[#5B606B]">
                Clear payment verification, settlement, and automatic refund guidelines for VeloRent renters.
              </p>

              <section className="space-y-1">
                <h3 className="font-display text-sm font-bold text-[#1C1F26]">
                  1. Accepted Payment Channels
                </h3>
                <p>
                  VeloRent accepts GCash/Maya E-wallets, InstaPay/PESONet bank transfers, and authorized card references. Always verify that the account name and total Peso amount match your reservation summary.
                </p>
              </section>

              <section className="space-y-1">
                <h3 className="font-display text-sm font-bold text-[#1C1F26]">
                  2. Proof Submission &amp; Owner Verification
                </h3>
                <p>
                  Upload a clear screenshot or receipt showing the reference number and date. The car owner reviews submitted proofs before releasing the vehicle for pickup.
                </p>
              </section>

              <section className="space-y-1">
                <h3 className="font-display text-sm font-bold text-[#1C1F26]">
                  3. Rejected Bookings &amp; Automatic Refunds
                </h3>
                <p>
                  If a paid reservation or payment proof is rejected by the car owner, VeloRent automatically generates a full refund record with a unique refund reference number (<span className="font-mono-num">RFND-...</span>) and visible rejection reason in My bookings and your printable receipt.
                </p>
              </section>

              <section className="space-y-1">
                <h3 className="font-display text-sm font-bold text-[#1C1F26]">
                  4. Resubmitting Corrected Payment Proof
                </h3>
                <p>
                  If only your payment screenshot was rejected (for example, blurred receipt or mismatched reference) while your reservation remains active, you may upload a corrected proof directly from My bookings.
                </p>
              </section>
            </>
          )}

          {currentTab === 'privacy' && (
            <>
              <p className="text-xs text-[#5B606B]">
                In compliance with the <strong>Philippine Data Privacy Act of 2012 (Republic Act No. 10173)</strong> and its Implementing Rules and Regulations.
              </p>

              <section className="space-y-1">
                <h3 className="font-display text-sm font-bold text-[#1C1F26]">
                  1. Personal Information Collected
                </h3>
                <p>
                  When you create a VeloRent account or submit a reservation, we collect your full name, email address, contact number, LTO driver&apos;s license number, expiration date, uploaded license copy, and reservation details.
                </p>
              </section>

              <section className="space-y-1">
                <h3 className="font-display text-sm font-bold text-[#1C1F26]">
                  2. Purpose &amp; Lawful Processing
                </h3>
                <p>
                  Your personal data is processed strictly to verify renter eligibility, coordinate vehicle pickups and driver assignments across Metro Manila hubs, confirm booking payments, prevent fraud, and maintain rental safety records.
                </p>
              </section>

              <section className="space-y-1">
                <h3 className="font-display text-sm font-bold text-[#1C1F26]">
                  3. Data Sharing &amp; Storage Security
                </h3>
                <p>
                  Information is accessible only to authorized VeloRent administrators and the car owner handling your reservation. We do not sell, rent, or disclose your personal records or license images to third-party advertisers.
                </p>
              </section>

              <section className="space-y-1">
                <h3 className="font-display text-sm font-bold text-[#1C1F26]">
                  4. Your Rights Under RA 10173
                </h3>
                <p>
                  As a data subject, you have the right to be informed, access your stored account information, request corrections to inaccurate license or contact details via your Profile page, or request account and data removal once all active rentals are settled.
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
