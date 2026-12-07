import { useState } from 'react';
import { Star, UploadCloud } from 'lucide-react';
import {
  Feedback,
  Payment,
  Reservation,
  User,
  Vehicle,
} from '../types';
import { formatPeso } from '../store/velorentStore';
import { Navbar } from '../components/Navbar';
import { Footer } from '../components/Footer';
import { VehicleMedia } from '../components/VehicleMedia';

interface BookingsPageProps {
  user: User | null;
  vehicles: Vehicle[];
  reservations: Reservation[];
  payments: Payment[];
  feedbacks: Feedback[];
  onNavigate: (path: string) => void;
  onLogout: () => void;
  onCancelReservation: (resId: number) => void;
  onSubmitFeedback: (payload: {
    reservationId: number;
    vehicleId: number;
    rating: number;
    driverRating?: number;
    comment: string;
    withDriver: boolean;
  }) => void;
}

export function BookingsPage({
  user,
  vehicles,
  reservations,
  payments,
  feedbacks,
  onNavigate,
  onLogout,
  onCancelReservation,
  onSubmitFeedback,
}: BookingsPageProps) {
  const [payFilter, setPayFilter] = useState<'All' | 'Pending' | 'Verified' | 'Rejected'>('All');
  const [ratingRes, setRatingRes] = useState<Reservation | null>(null);
  const [rating, setRating] = useState(5);
  const [driverRating, setDriverRating] = useState(5);
  const [comment, setComment] = useState('');

  const myReservations = user
    ? reservations
        .filter((r) => r.userId === user.id)
        .slice()
        .sort((a, b) => b.id - a.id)
    : [];

  const activeReservations = myReservations.filter((r) =>
    ['Pending', 'Unconfirmed', 'Approved', 'Ongoing'].includes(r.status),
  );
  const previousReservations = myReservations.filter((r) =>
    ['Completed', 'Rejected', 'Cancelled'].includes(r.status),
  );

  const myPayments = user
    ? payments
        .filter((p) => p.userId === user.id)
        .filter((p) => (payFilter === 'All' ? true : p.status === payFilter))
        .slice()
        .sort((a, b) => b.id - a.id)
    : [];

  const statusTone = (status: string) => {
    if (status === 'Approved' || status === 'Completed' || status === 'Verified') {
      return 'text-[#1E6B34]';
    }
    if (status === 'Pending' || status === 'Unconfirmed' || status === 'Ongoing') {
      return 'text-[#B45309]';
    }
    return 'text-[#B3261E]';
  };

  const handlePublishReview = (e: React.FormEvent) => {
    e.preventDefault();
    if (!ratingRes || !comment.trim()) return;
    onSubmitFeedback({
      reservationId: ratingRes.id,
      vehicleId: ratingRes.vehicleId,
      rating,
      driverRating: ratingRes.withDriver ? driverRating : undefined,
      comment: comment.trim(),
      withDriver: ratingRes.withDriver,
    });
    setRatingRes(null);
    setComment('');
  };

  return (
    <div className="min-h-screen bg-[#F3F4F6] text-[#1C1F26]">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <Navbar user={user} currentPath="/bookings" onNavigate={onNavigate} onLogout={onLogout} />

        <div className="mt-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-[#6B47E9]">Customer portal</p>
            <h1 className="font-display mt-1 text-3xl font-extrabold tracking-tight">
              My bookings
            </h1>
          </div>
          {user && (
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="h-10 rounded-lg border border-[#D5D8DE] bg-white px-4 text-sm font-semibold text-[#1C1F26] hover:bg-[#F7F8FA] cursor-pointer"
            >
              Browse vehicles
            </button>
          )}
        </div>

        {!user ? (
          <div className="mt-8 rounded-2xl border border-[#E2E5EC] bg-white p-10 text-center">
            <h2 className="font-display text-xl font-bold">Sign in to view your reservations</h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-[#5B606B]">
              Track reservation approvals, upload payment proofs, and review completed trips in one place.
            </p>
            <div className="mt-6 flex justify-center gap-3">
              <button
                type="button"
                onClick={() => onNavigate('/login')}
                className="h-10 rounded-lg bg-[#6B47E9] px-5 text-sm font-semibold text-white hover:bg-[#5935D6] cursor-pointer"
              >
                Log in
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/signup')}
                className="h-10 rounded-lg border border-[#1C1F26] bg-white px-5 text-sm font-semibold text-[#1C1F26] cursor-pointer"
              >
                Sign up
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-8 space-y-10">
            {/* Section 1: Ongoing & Active Reservations */}
            <section>
              <h2 className="font-display text-lg font-bold text-[#1C1F26]">
                Ongoing &amp; active reservations
              </h2>

              {activeReservations.length === 0 ? (
                <div className="mt-3 rounded-2xl border border-[#E2E5EC] bg-white p-6 text-sm text-[#5B606B]">
                  No active or pending bookings right now.
                </div>
              ) : (
                <div className="mt-3 space-y-3">
                  {activeReservations.map((res) => {
                    const vehicle = vehicles.find((v) => v.id === res.vehicleId);
                    const payment = payments.find((p) => p.resId === res.id);

                    return (
                      <article
                        key={res.id}
                        className="flex flex-col gap-4 rounded-2xl border border-[#E2E5EC] bg-white p-5 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="flex items-center gap-4">
                          <div className="h-20 w-28 shrink-0 overflow-hidden rounded-xl border border-[#ECEDF2]">
                            <VehicleMedia
                              src={vehicle?.imageUrl}
                              alt={vehicle ? `${vehicle.brand} ${vehicle.model}` : 'Vehicle'}
                              brand={vehicle?.brand || 'Car'}
                              model={vehicle?.model || ''}
                              type={vehicle?.type || 'Sedan'}
                              className="h-full w-full"
                            />
                          </div>
                          <div>
                            <p className="text-sm font-bold text-[#1C1F26]">
                              <span className="font-mono-num text-[#5B606B]">#{res.id}</span> ·{' '}
                              {vehicle ? `${vehicle.brand} ${vehicle.model}` : `Vehicle #${res.vehicleId}`}
                            </p>
                            <p className="mt-1 text-xs text-[#5B606B] tabular-nums">
                              <span className="font-mono-num">{res.start}</span> to{' '}
                              <span className="font-mono-num">{res.end}</span> ·{' '}
                              <strong className="text-[#1C1F26]">{formatPeso(res.total)}</strong> ·{' '}
                              {res.withDriver ? 'With driver' : 'Self-drive'}
                            </p>
                            <p className="mt-1.5 text-xs">
                              Reservation:{' '}
                              <strong className={statusTone(res.status)}>{res.status}</strong> ·
                              Payment:{' '}
                              <strong className={payment ? statusTone(payment.status) : 'text-[#5B606B]'}>
                                {payment ? payment.status : 'Awaiting proof'}
                              </strong>
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onNavigate(`/vehicle/${res.vehicleId}`)}
                            className="h-9 rounded-lg border border-[#D5D8DE] bg-white px-3.5 text-xs font-semibold text-[#1C1F26] hover:bg-[#F8F9FB] cursor-pointer"
                          >
                            View details
                          </button>
                          {(!payment || payment.status === 'Rejected') && (
                            <button
                              type="button"
                              onClick={() => onNavigate(`/checkout/${res.id}`)}
                              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#6B47E9] px-3.5 text-xs font-semibold text-white hover:bg-[#5935D6] cursor-pointer"
                            >
                              <UploadCloud className="h-3.5 w-3.5" />
                              {payment?.status === 'Rejected' ? 'Resubmit payment' : 'Review & pay'}
                            </button>
                          )}
                          {(res.status === 'Pending' || res.status === 'Unconfirmed') && (
                            <button
                              type="button"
                              onClick={() => onCancelReservation(res.id)}
                              className="h-9 rounded-lg border border-[#F1C5C2] bg-white px-3.5 text-xs font-semibold text-[#B3261E] hover:bg-[#FEF2F2] cursor-pointer"
                            >
                              Cancel request
                            </button>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Section 2: Previous Reservations + Interactive Rate Your Rental card (Wireframe Page 6) */}
            <section className="grid grid-cols-1 gap-6 lg:grid-cols-[1.5fr_1fr] lg:items-start">
              <div>
                <h2 className="font-display text-lg font-bold text-[#1C1F26]">
                  Previous reservations
                </h2>
                <div className="mt-3 overflow-x-auto rounded-2xl border border-[#E2E5EC] bg-white">
                  <table className="w-full border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-[#E2E5EC] bg-[#F8F9FB] text-xs font-semibold text-[#5B606B]">
                        <th className="px-4 py-3">ID</th>
                        <th className="px-4 py-3">Vehicle</th>
                        <th className="px-4 py-3">Dates</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3 text-right">Review</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#ECEDF2]">
                      {previousReservations.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-4 py-6 text-center text-xs text-[#5B606B]">
                            No past reservations yet.
                          </td>
                        </tr>
                      ) : (
                        previousReservations.map((res) => {
                          const veh = vehicles.find((v) => v.id === res.vehicleId);
                          const fb = feedbacks.find((f) => f.reservationId === res.id);
                          return (
                            <tr key={res.id}>
                              <td className="font-mono-num px-4 py-3 text-xs">#{res.id}</td>
                              <td className="px-4 py-3 font-medium">
                                {veh ? `${veh.brand} ${veh.model}` : 'Vehicle'}
                              </td>
                              <td className="font-mono-num px-4 py-3 text-xs text-[#5B606B]">
                                {res.start} → {res.end}
                              </td>
                              <td className={`px-4 py-3 text-xs font-semibold ${statusTone(res.status)}`}>
                                {res.status}
                              </td>
                              <td className="px-4 py-3 text-right">
                                {res.status === 'Completed' ? (
                                  fb ? (
                                    <span className="text-xs font-semibold text-[#1E6B34]">
                                      ★ {fb.rating}/5 Submitted
                                    </span>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setRatingRes(res);
                                        setRating(5);
                                        setDriverRating(5);
                                        setComment('');
                                      }}
                                      className="h-8 rounded-lg bg-[#6B47E9] px-3 text-xs font-semibold text-white hover:bg-[#5935D6] cursor-pointer"
                                    >
                                      Rate vehicle
                                    </button>
                                  )
                                ) : (
                                  <span className="text-xs text-[#7B8190]">Not applicable</span>
                                )}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Rate Your Rental side card */}
              <aside className="rounded-2xl border border-[#E2E5EC] bg-white p-5">
                <h3 className="font-display text-base font-bold text-[#1C1F26]">
                  Rate your rental
                </h3>
                {ratingRes ? (
                  <form onSubmit={handlePublishReview} className="mt-3 space-y-3">
                    <p className="text-xs text-[#5B606B]">
                      {(() => {
                        const v = vehicles.find((x) => x.id === ratingRes.vehicleId);
                        return v ? `${v.brand} ${v.model} · #${ratingRes.id}` : `#${ratingRes.id}`;
                      })()}
                    </p>
                    <div className="flex items-center gap-1.5">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <button
                          key={star}
                          type="button"
                          onClick={() => setRating(star)}
                          aria-label={`Rate ${star} stars`}
                          className="rounded-md p-1.5 hover:bg-[#F4F5F7] cursor-pointer"
                        >
                          <Star
                            className={`h-5 w-5 ${
                              star <= rating
                                ? 'fill-[#6B47E9] text-[#6B47E9]'
                                : 'text-[#D5D8DE]'
                            }`}
                          />
                        </button>
                      ))}
                    </div>
                    {ratingRes.withDriver && (
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-[#5B606B]">
                          Driver rating
                        </label>
                        <select
                          value={driverRating}
                          onChange={(e) => setDriverRating(Number(e.target.value))}
                          className="h-9 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-3 text-xs"
                        >
                          {[5, 4, 3, 2, 1].map((n) => (
                            <option key={n} value={n}>
                              {n} / 5 Stars
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-[#5B606B]">
                        Your feedback
                      </label>
                      <textarea
                        rows={3}
                        required
                        placeholder="How was the vehicle and handoff experience?"
                        value={comment}
                        onChange={(e) => setComment(e.target.value)}
                        className="w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] p-3 text-sm"
                      />
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="submit"
                        className="h-10 flex-1 rounded-lg bg-[#6B47E9] px-4 text-xs font-semibold text-white hover:bg-[#5935D6] cursor-pointer"
                      >
                        Submit review
                      </button>
                      <button
                        type="button"
                        onClick={() => setRatingRes(null)}
                        className="h-10 rounded-lg border border-[#D5D8DE] px-3 text-xs font-semibold cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                ) : (
                  <p className="mt-2 text-xs leading-relaxed text-[#5B606B]">
                    Select <strong>Rate vehicle</strong> on any completed trip to submit a rating and written review.
                  </p>
                )}
              </aside>
            </section>

            {/* Section 3: Payments and Transaction History */}
            <section>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-lg font-bold text-[#1C1F26]">
                  Payments and transaction history
                </h2>
                <select
                  aria-label="Filter payments by status"
                  value={payFilter}
                  onChange={(e) =>
                    setPayFilter(e.target.value as 'All' | 'Pending' | 'Verified' | 'Rejected')
                  }
                  className="h-9 rounded-lg border border-[#D5D8DE] bg-white px-3 text-xs font-semibold"
                >
                  <option value="All">Status: All</option>
                  <option value="Pending">Pending</option>
                  <option value="Verified">Verified</option>
                  <option value="Rejected">Rejected</option>
                </select>
              </div>

              <div className="mt-3 overflow-x-auto rounded-2xl border border-[#E2E5EC] bg-white">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#E2E5EC] bg-[#F8F9FB] text-xs font-semibold text-[#5B606B]">
                      <th className="px-4 py-3">Transaction</th>
                      <th className="px-4 py-3">Reservation</th>
                      <th className="px-4 py-3">Date</th>
                      <th className="px-4 py-3">Method &amp; Ref</th>
                      <th className="px-4 py-3 text-right">Amount</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Receipt</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ECEDF2]">
                    {myPayments.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-4 py-6 text-center text-xs text-[#5B606B]">
                          No payment records found for this filter.
                        </td>
                      </tr>
                    ) : (
                      myPayments.map((p) => (
                        <tr key={p.id}>
                          <td className="font-mono-num px-4 py-3 text-xs">#{p.id}</td>
                          <td className="font-mono-num px-4 py-3 text-xs">#{p.resId}</td>
                          <td className="font-mono-num px-4 py-3 text-xs text-[#5B606B]">
                            {p.submittedAt}
                          </td>
                          <td className="px-4 py-3 text-xs">
                            <span className="font-medium">{p.method}</span> ·{' '}
                            <span className="font-mono-num text-[#5B606B]">{p.ref}</span>
                          </td>
                          <td className="font-mono-num px-4 py-3 text-right font-semibold">
                            {formatPeso(p.amount)}
                          </td>
                          <td className={`px-4 py-3 text-xs font-semibold ${statusTone(p.status)}`}>
                            {p.status}
                          </td>
                          <td className="px-4 py-3 text-right text-xs">
                            {p.status === 'Rejected' ? (
                              <button
                                type="button"
                                onClick={() => onNavigate(`/checkout/${p.resId}`)}
                                className="font-semibold text-[#6B47E9] hover:underline cursor-pointer"
                              >
                                Resubmit
                              </button>
                            ) : p.proofDataUrl ? (
                              <a
                                href={p.proofDataUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="font-semibold text-[#6B47E9] hover:underline"
                              >
                                View
                              </a>
                            ) : (
                              <span className="text-[#5B606B]">{p.proofName || 'Logged'}</span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}
      </div>
      <Footer onNavigate={onNavigate} />
    </div>
  );
}
