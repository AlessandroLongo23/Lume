import { NextRequest, NextResponse } from 'next/server';
import { createClient as createServerClient } from '@/lib/supabase/server';
import { getCallerProfile } from '@/lib/gateway/getCallerProfile';
import { isSalonStaff, canManageSalon } from '@/lib/auth/roles';
import { sendBookingEmail } from '@/lib/email/bookingConfirmation';
import { createAdminClient, type AdminClient } from '@/lib/supabase/admin';
import { isJsonObject } from '@/lib/supabase/json';
import type { Json } from '@/lib/supabase/types';
import { requestOrigin } from '@/lib/utils/request-origin';

// Sub-project G: staff-side approve / decline for online bookings.
//
// Inputs: { action: 'approve' | 'decline' }
// Outputs: { success, status, email_sent } | { success: false, error }
//
// Auth:
//   * Caller must be salon staff (owner / operator / impersonating admin).
//   * Fiche must belong to caller's active salon.
//   * Fiche.status must currently be 'pending_approval'.
//   * approval_scope (from salons.booking_config) decides who may act:
//       - 'chosen_operator' (default): the assigned operator OR an owner/admin.
//       - 'any_staff': any active staff member.
//
// Side effects:
//   * Updates fiche status via update_fiche_with_audit (audit row inserted).
//   * Best-effort confirmation/decline email via Resend.

type BookingConfig = {
  approval_scope?: 'chosen_operator' | 'any_staff';
};

type FicheRow = {
  id: string;
  salon_id: string;
  status: string;
  datetime: string;
  client_id: string;
  cancel_token: string | null;
  /** What the visitor typed on the web form. Null on bookings from the client app. */
  booking_contact: Json;
};

type ServiceRow = {
  operator_id: string | null;
  service_id: string | null;
  name: string | null;
  duration: number;
};

type SalonRow = {
  name: string;
  slug: string | null;
  brand_color: string | null;
  logo_url: string | null;
  address: string | null;
  city: string | null;
  cap: string | null;
  province: string | null;
  phone: string | null;
  booking_config: BookingConfig | null;
  email_notifications: Json;
};

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id: ficheId } = await params;
  if (!ficheId) {
    return NextResponse.json({ success: false, error: 'ID prenotazione mancante.' }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: 'Richiesta non valida.' }, { status: 400 });
  }
  const action = (body as { action?: unknown })?.action;
  if (action !== 'approve' && action !== 'decline') {
    return NextResponse.json({ success: false, error: 'Azione non valida.' }, { status: 400 });
  }

  const supabase = await createServerClient();
  const profile = await getCallerProfile(supabase);
  if (!profile) {
    return NextResponse.json({ success: false, error: 'Non autenticato.' }, { status: 401 });
  }
  if (!isSalonStaff(profile.role)) {
    return NextResponse.json({ success: false, error: 'Non autorizzato.' }, { status: 403 });
  }

  const admin = createAdminClient();

  // Pull fiche + fiche_services + salon + client in three small queries so
  // each one is a clear failure surface. Fiche has 1:N services but for
  // online bookings there's always exactly one — guarded by an explicit
  // assertion below.
  const { data: fiche, error: ficheErr } = await admin
    .from('fiches')
    .select('id, salon_id, status, datetime, client_id, cancel_token, booking_contact')
    .eq('id', ficheId)
    .maybeSingle<FicheRow>();
  if (ficheErr || !fiche) {
    return NextResponse.json({ success: false, error: 'Prenotazione non trovata.' }, { status: 404 });
  }
  if (fiche.salon_id !== profile.salon_id) {
    return NextResponse.json({ success: false, error: 'Non autorizzato.' }, { status: 403 });
  }
  if (fiche.status !== 'pending_approval') {
    return NextResponse.json(
      { success: false, error: 'Questa prenotazione non è in attesa di approvazione.' },
      { status: 409 },
    );
  }

  const { data: services, error: svcErr } = await admin
    .from('fiche_services')
    .select('operator_id, service_id, name, duration')
    .eq('fiche_id', ficheId)
    .order('start_time', { ascending: true });
  if (svcErr || !services?.length) {
    return NextResponse.json({ success: false, error: 'Dati prenotazione incompleti.' }, { status: 500 });
  }
  const firstService = services[0] as ServiceRow;

  const { data: salon, error: salonErr } = await admin
    .from('salons')
    .select('name, slug, brand_color, logo_url, address, city, cap, province, phone, booking_config, email_notifications')
    .eq('id', fiche.salon_id)
    .maybeSingle<SalonRow>();
  if (salonErr || !salon) {
    return NextResponse.json({ success: false, error: 'Salone non trovato.' }, { status: 500 });
  }

  const approvalScope = salon.booking_config?.approval_scope ?? 'chosen_operator';

  // 'chosen_operator': caller must be the operator on the booking, OR
  // anyone allowed to manage the salon (owner / impersonating admin).
  if (approvalScope === 'chosen_operator' && !canManageSalon(profile.role)) {
    const { data: op } = firstService.operator_id
      ? await admin.from('operators').select('user_id').eq('id', firstService.operator_id).maybeSingle()
      : { data: null };
    if (op?.user_id !== profile.id) {
      return NextResponse.json(
        { success: false, error: 'Solo l\'operatore assegnato (o il titolare) può gestire questa prenotazione.' },
        { status: 403 },
      );
    }
  }
  // 'any_staff' is already covered by the isSalonStaff guard above; owners
  // get the canManageSalon shortcut in the 'chosen_operator' branch.

  const newStatus = action === 'approve' ? 'created' : 'cancelled';
  const reason = action === 'approve' ? 'Prenotazione online approvata' : 'Prenotazione online rifiutata';

  const { error: rpcErr } = await supabase.rpc('update_fiche_with_audit', {
    p_fiche_id: ficheId,
    p_patch: { status: newStatus },
    p_reason: reason,
  });
  if (rpcErr) {
    console.error('update_fiche_with_audit failed:', rpcErr);
    return NextResponse.json(
      { success: false, error: 'Impossibile aggiornare la prenotazione.' },
      { status: 500 },
    );
  }

  // Email is best-effort: a delivery failure must not bubble up as a booking
  // failure — the status change is already committed.
  let emailSent = false;
  const recipient = await loadRecipient(admin, fiche);
  if (recipient.email) {
    try {
      // Approved emails get the cancel link so the client can pull out
      // before the cancel window closes. Declined emails skip it — the
      // booking no longer exists in a cancellable state. Falls back to
      // null when slug or token is missing (older legacy bookings).
      const cancelUrl =
        action === 'approve' && salon.slug && fiche.cancel_token
          ? `${requestOrigin(request)}/${salon.slug}/prenotazione/${fiche.cancel_token}`
          : null;

      await sendBookingEmail({
        toEmail: recipient.email,
        toFirstName: recipient.firstName,
        variant: action === 'approve' ? 'approved' : 'declined',
        salon: {
          name: salon.name,
          brandColor: salon.brand_color,
          logoUrl: salon.logo_url,
          address: salon.address,
          city: salon.city,
          cap: salon.cap,
          province: salon.province,
          phone: salon.phone,
        },
        booking: {
          serviceName: firstService.name ?? 'Servizio prenotato',
          startAt: new Date(fiche.datetime),
          durationMinutes: firstService.duration,
        },
        cancelUrl,
      }, salon);
      emailSent = true;
    } catch (err) {
      console.error('Booking approval/decline email failed:', err);
    }
  }

  return NextResponse.json({ success: true, status: newStatus, email_sent: emailSent });
}

/**
 * Who asked for the booking. A web booking is answered at the address typed on
 * the form: the phone may match the card of somebody else in the family.
 */
async function loadRecipient(
  admin: AdminClient,
  fiche: FicheRow,
): Promise<{ email: string | null; firstName: string }> {
  if (isJsonObject(fiche.booking_contact)) {
    const { email, first_name: firstName } = fiche.booking_contact;
    return {
      email: typeof email === 'string' && email ? email : null,
      firstName: typeof firstName === 'string' ? firstName : '',
    };
  }
  const { data: client } = await admin
    .from('clients')
    .select('email, firstName')
    .eq('id', fiche.client_id)
    .maybeSingle();
  return { email: client?.email ?? null, firstName: client?.firstName ?? '' };
}
