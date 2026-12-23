import { NextRequest, NextResponse } from 'next/server';
import { createClient as createServerClient } from '@/lib/supabase/server';
import { getCallerProfile } from '@/lib/gateway/getCallerProfile';
import { logActivity } from '@/lib/gateway/logActivity';
import { canManageSalon } from '@/lib/auth/roles';
import { createAdminClient } from '@/lib/supabase/admin';
import { deleteUnusedLogins } from '@/lib/server/deleteSalonCascade';
import { operatorHasAppointmentsMessage } from '@/lib/server/operatorHasAppointments';

const ENTITIES = [
  'clients',
  'operators',
  'services',
  'products',
  'orders',
  'fiches',
  'coupons',
  'abbonamenti',
] as const;

type Entity = typeof ENTITIES[number];

const ENTITY_PLURAL_IT: Record<Entity, string> = {
  clients: 'i clienti',
  operators: 'gli operatori',
  services: 'i servizi',
  products: 'i prodotti',
  orders: 'gli ordini',
  fiches: 'le fiches',
  coupons: 'i coupon',
  abbonamenti: 'gli abbonamenti',
};

export async function POST(request: NextRequest) {
  try {
    const supabase = await createServerClient();
    const profile = await getCallerProfile(supabase);

    if (!profile || !canManageSalon(profile.role)) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 403 });
    }

    const { entity } = await request.json();
    if (!entity || !ENTITIES.includes(entity)) {
      return NextResponse.json({ success: false, error: 'Invalid entity' }, { status: 400 });
    }

    const admin = createAdminClient();
    // One transaction. The owner's own card stays, and lines of past
    // appointments outlive the service, product or operator they point to.
    const { data: userIds, error: dbError } = await admin.rpc('delete_all_rows', {
      p_salon_id: profile.salon_id,
      p_entity: entity,
    });
    if (dbError) {
      const refusal = operatorHasAppointmentsMessage(dbError);
      if (refusal) return NextResponse.json({ success: false, error: refusal }, { status: 409 });
      throw dbError;
    }
    await deleteUnusedLogins(admin, userIds);

    await logActivity({
      salonId: profile.salon_id,
      actorId: profile.id,
      entityType: entity,
      action: 'bulk',
      summary: `ha eliminato tutti ${ENTITY_PLURAL_IT[entity as Entity]}`,
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error deleting all:', error);
    return NextResponse.json({ success: false, error: "Errore durante l'eliminazione." }, { status: 500 });
  }
}
