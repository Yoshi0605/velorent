import { useState } from 'react';
import { PolicyModal, PolicyTab } from './PolicyModal';

interface FooterProps {
  onNavigate: (path: string) => void;
}

export function Footer({ onNavigate }: FooterProps) {
  const [policyOpen, setPolicyOpen] = useState(false);
  const [policyTab, setPolicyTab] = useState<PolicyTab>('rental');

  const goSection = (id: string) => {
    onNavigate('/');
    setTimeout(() => {
      document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
    }, 80);
  };

  return (
    <footer className="mt-24 border-t border-[#262938] bg-[#171923] text-[#D0D3E2]">
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
        <div className="grid grid-cols-1 gap-10 md:grid-cols-[1.6fr_1fr_1fr]">
          {/* Brand & Metro Manila Context */}
          <div>
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="font-display text-2xl font-extrabold tracking-tight text-white cursor-pointer"
            >
              <span className="text-[#9E87FA]">Velo</span>Rent
            </button>
            <p className="mt-3 max-w-sm text-sm leading-relaxed text-[#A3A8BD]">
              Simple, reliable car rentals across Metro Manila with live calendar availability, optional drivers, and verified bookings.
            </p>
            <p className="mt-4 text-xs text-[#858B9F]">
              Makati CBD · BGC Taguig · Quezon City · Pasay NAIA · Ortigas
            </p>
            <p className="mt-2 text-xs text-[#A3A8BD]">
              Support:{' '}
              <a href="mailto:support@velorent.ph" className="text-[#C4B5FD] hover:underline">
                support@velorent.ph
              </a>{' '}
              · DPO:{' '}
              <a href="mailto:dpo@velorent.ph" className="text-[#C4B5FD] hover:underline">
                dpo@velorent.ph
              </a>
            </p>
          </div>

          {/* For Renters */}
          <div>
            <h3 className="font-display text-sm font-bold text-white">For renters</h3>
            <ul className="mt-3.5 space-y-2.5 text-sm text-[#A3A8BD]">
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('/')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  Browse vehicles
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => goSection('how-it-works')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  How it works
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => goSection('why-velorent')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  Why VeloRent
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => goSection('faq')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  FAQ
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('/bookings')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  My bookings
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('/profile')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  Driver&apos;s license &amp; profile
                </button>
              </li>
            </ul>
          </div>

          {/* For Pilot Dealers */}
          <div>
            <h3 className="font-display text-sm font-bold text-white">For pilot dealers</h3>
            <ul className="mt-3.5 space-y-2.5 text-sm text-[#A3A8BD]">
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('/admin')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  Owner portal
                </button>
              </li>
              <li>
                <a
                  href="mailto:support@velorent.ph?subject=VeloRent%20Partner%20Dealer%20Onboarding"
                  className="hover:text-white transition-colors"
                >
                  Partner dealer inquiry
                </a>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('/login')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  Log in
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('/signup')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  Create renter account
                </button>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col gap-3 border-t border-[#262938] pt-6 text-xs text-[#858B9F] sm:flex-row sm:items-center sm:justify-between">
          <p>
            © {new Date().getFullYear()} VeloRent Metro Manila · Beta Pilot &amp; Sandbox Preview (test payments only — use sample IDs during evaluation).
          </p>
          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => {
                setPolicyTab('rental');
                setPolicyOpen(true);
              }}
              className="hover:text-white transition-colors cursor-pointer"
            >
              Rental Policies
            </button>
            <button
              type="button"
              onClick={() => {
                setPolicyTab('privacy');
                setPolicyOpen(true);
              }}
              className="hover:text-white transition-colors cursor-pointer"
            >
              Data Privacy Act (RA 10173)
            </button>
          </div>
        </div>
      </div>

      <PolicyModal
        open={policyOpen}
        activeTab={policyTab}
        onTabChange={setPolicyTab}
        onClose={() => setPolicyOpen(false)}
      />
    </footer>
  );
}
