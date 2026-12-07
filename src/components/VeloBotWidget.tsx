import { useEffect, useRef, useState } from 'react';
import { Bot, Send, X } from 'lucide-react';
import { Payment, Reservation, User, Vehicle } from '../types';

interface VeloBotWidgetProps {
  currentPage: string;
  user: User | null;
  vehicles: Vehicle[];
  reservations: Reservation[];
  payments: Payment[];
}

interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  isGreeting?: boolean;
}

const INITIAL_GREETING: ChatMessage = {
  id: 'velobot-greeting',
  role: 'model',
  text: 'Hi! I can help with vehicles, reservations and payments. What do you need?',
  isGreeting: true,
};

const QUICK_PROMPTS = [
  'How do I reserve a vehicle?',
  'What are the rental rates?',
  'Check my payment status',
  'Rental policies',
];

export function VeloBotWidget({
  currentPage,
  user,
  vehicles,
  reservations,
  payments,
}: VeloBotWidgetProps) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([INITIAL_GREETING]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (open) {
      endRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, loading, open]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && open) {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  const sendQuestion = async (rawText: string) => {
    const text = rawText.trim();
    if (!text || loading) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text,
    };

    const historyPayload = messages
      .filter((m) => !m.isGreeting)
      .map((m) => ({ role: m.role, text: m.text }));

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setErrorMsg('');
    setLoading(true);

    const userBookings = user
      ? reservations
          .filter((r) => r.userId === user.id)
          .map((r) => {
            const veh = vehicles.find((v) => v.id === r.vehicleId);
            const pay = payments.find((p) => p.resId === r.id);
            return {
              id: r.id,
              vehicleLabel: veh ? `${veh.brand} ${veh.model}` : 'Vehicle',
              start: r.start,
              end: r.end,
              status: r.status,
              total: r.total,
              paymentStatus: pay ? pay.status : 'Not submitted',
              paymentMethod: pay?.method,
            };
          })
      : [];

    try {
      const res = await fetch('/api/velobot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: text,
          history: historyPayload,
          context: {
            currentPage,
            userName: user ? `${user.first} ${user.last}` : null,
            userRole: user?.role || null,
            licenseStatus: user?.licenseStatus || null,
            vehicles: vehicles.map((v) => ({
              brand: v.brand,
              model: v.model,
              year: v.year,
              seats: v.seats,
              trans: v.trans,
              fuel: v.fuel,
              rate: v.rate,
              driverRate: v.driverRate,
              withDriverAvailable: v.withDriverAvailable,
              available: v.available,
              hub: v.hub,
            })),
            userBookings,
          },
        }),
      });

      const contentType = res.headers.get('content-type') || '';
      const rawText = await res.text();
      let data: { reply?: string; error?: string } = {};

      if (contentType.includes('application/json') || rawText.trim().startsWith('{')) {
        try {
          data = JSON.parse(rawText) as { reply?: string; error?: string };
        } catch {
          data = {};
        }
      }

      if (!res.ok || !data.reply) {
        if (res.ok && !contentType.includes('application/json')) {
          setErrorMsg(
            'VeloBot could not reach the /api/velobot backend (the server returned an HTML page instead of JSON). Redeploy with /api/velobot and GEMINI_API_KEY configured on Vercel, or run the full-stack dev server.',
          );
          return;
        }
        setErrorMsg(
          data.error || `Request failed (${res.status}). Please try again.`,
        );
        return;
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `m-${Date.now()}`,
          role: 'model',
          text: data.reply!,
        },
      ]);
    } catch {
      setErrorMsg('Network error reaching VeloBot. Please check your connection and try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendQuestion(input);
  };

  return (
    <>
      {/* Floating bottom-right trigger matching Wireframes Pages 1, 2, 4, 6 */}
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Ask VeloBot AI chat"
          className="fixed right-5 bottom-5 z-40 inline-flex h-11 items-center gap-2 rounded-xl border border-white/10 bg-[#171923] px-4 text-sm font-semibold text-white shadow-lg transition-colors hover:bg-[#232637] cursor-pointer"
        >
          <Bot className="h-4 w-4 text-[#C4B5FD]" />
          <span>Ask VeloBot</span>
        </button>
      )}

      {/* Slide-over chat panel matching Wireframe Page 8 (page stays visible on the left) */}
      {open && (
        <div
          className="fixed inset-0 z-50 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="VeloBot AI assistant"
        >
          <div
            aria-hidden="true"
            onClick={() => setOpen(false)}
            className="flex-1 bg-black/25 backdrop-blur-[1px]"
          />

          <aside className="flex h-full w-full max-w-[420px] flex-col border-l border-[#E2E5EC] bg-white shadow-2xl">
            {/* Header */}
            <div className="flex items-center justify-between bg-[#171923] px-5 py-4 text-white">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#6B47E9]/25 text-[#C4B5FD]">
                  <Bot className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="font-display text-base font-bold leading-tight">
                    VeloBot
                  </h2>
                  <p className="text-xs text-[#B7B4D4]">
                    AI assistant for VeloRent
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close VeloBot"
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-white/85 hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
                <span>Close</span>
              </button>
            </div>

            {/* Conversation history */}
            <div className="flex-1 space-y-3 overflow-y-auto bg-[#F8F9FB] px-4 py-4">
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex ${
                    msg.role === 'user' ? 'justify-end' : 'justify-start'
                  }`}
                >
                  <div
                    className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                      msg.role === 'user'
                        ? 'rounded-tr-sm bg-[#6B47E9] text-white'
                        : 'rounded-tl-sm border border-[#E2E5EC] bg-white text-[#1C1F26]'
                    }`}
                  >
                    {msg.text}
                  </div>
                </div>
              ))}

              {loading && (
                <div className="flex justify-start">
                  <div className="rounded-2xl rounded-tl-sm border border-[#E2E5EC] bg-white px-4 py-2.5 text-xs font-medium text-[#5B606B]">
                    VeloBot is typing...
                  </div>
                </div>
              )}

              {errorMsg && (
                <div className="rounded-xl border border-[#F1C5C2] bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#B3261E]">
                  {errorMsg}
                </div>
              )}

              <div ref={endRef} />
            </div>

            {/* Quick suggestion prompts matching Wireframe Page 8 */}
            <div className="border-t border-[#ECEDF2] bg-white px-4 pt-3 pb-2">
              <div className="flex flex-wrap gap-1.5">
                {QUICK_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    disabled={loading}
                    onClick={() => void sendQuestion(prompt)}
                    className="rounded-lg border border-[#DCE0E8] bg-[#F8F9FB] px-2.5 py-1.5 text-xs font-medium text-[#1C1F26] transition-colors hover:border-[#6B47E9] hover:bg-[#F5F2FF] hover:text-[#6B47E9] disabled:opacity-50 cursor-pointer"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>

            {/* Composer */}
            <form
              onSubmit={handleSubmit}
              className="flex items-center gap-2 bg-white px-4 pt-2 pb-4"
            >
              <input
                type="text"
                aria-label="Ask VeloBot a question"
                placeholder="Type your question..."
                value={input}
                onChange={(e) => setInput(e.target.value)}
                disabled={loading}
                className="h-10 flex-1 rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-3 text-sm text-[#1C1F26] placeholder:text-[#7B8190]"
              />
              <button
                type="submit"
                disabled={loading || !input.trim()}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#6B47E9] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#5935D6] disabled:opacity-50 cursor-pointer shrink-0"
              >
                <span>Send</span>
                <Send className="h-3.5 w-3.5" />
              </button>
            </form>
          </aside>
        </div>
      )}
    </>
  );
}
