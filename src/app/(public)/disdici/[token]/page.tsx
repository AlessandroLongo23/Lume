import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { loadBookingByToken } from '@/lib/gateway/loadPublicSalon';
import { BookingManagePage } from '@/lib/components/public/BookingManagePage';
import { getBrandStyleCSS } from '@/lib/utils/brand-style';

export const metadata: Metadata = {
  title: 'Il tuo appuntamento · Lume',
  robots: { index: false, follow: false },
};

// "Disdici" link of the appointment reminder (WhatsApp button or email).
// Unlike `<slug>/prenotazione/<token>` it does not need the salon's public
// booking page: every salon can send reminders, with or without a slug or
// online booking. The reminder token lets the client cancel up to the start
// of the appointment (see migration 2026_12_21_appointment_reminders.sql);
// the page still asks "Sei sicuro?" before cancelling.
export default async function ReminderCancelPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[0-9a-f]{16,64}$/i.test(token)) notFound();

  const booking = await loadBookingByToken(token);
  if (!booking) notFound();

  const brandStyle = getBrandStyleCSS(booking.salon_brand_color);
  return (
    <>
      {brandStyle && <style dangerouslySetInnerHTML={{ __html: brandStyle }} />}
      <main className="mx-auto max-w-xl px-4 py-10 sm:py-14">
        <BookingManagePage booking={booking} />
      </main>
    </>
  );
}
