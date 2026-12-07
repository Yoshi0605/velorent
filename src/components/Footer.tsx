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
              Centralized peer-to-peer and fleet vehicle reservations across Metro Manila with real-time availability, optional drivers, and verified renter records.
            </p>
            <p className="mt-4 text-xs text-[#858B9F]">
              Makati CBD · BGC Taguig · Quezon City · Pasay NAIA · Ortigas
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
                  Browse fleet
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

          {/* For Vehicle Owners */}
          <div>
            <h3 className="font-display text-sm font-bold text-white">For vehicle owners</h3>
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
                <button
                  type="button"
                  onClick={() => goSection('how-it-works')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  List your vehicle
                </button>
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
                  Create account
                </button>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col gap-3 border-t border-[#262938] pt-6 text-xs text-[#858B9F] sm:flex-row sm:items-center sm:justify-between">
          <p>© {new Date().getFullYear()} VeloRent Metro Manila. All rights reserved.</p>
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
