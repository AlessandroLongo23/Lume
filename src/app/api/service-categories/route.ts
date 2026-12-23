import { NextRequest, NextResponse } from 'next/server';
import { createClient as createServerClient } from '@/lib/supabase/server';
import { getCallerProfile } from '@/lib/gateway/getCallerProfile';
import { logActivity } from '@/lib/gateway/logActivity';
import { canManageSalon } from '@/lib/auth/roles';
import { pickAllowed } from '@/lib/utils/pickAllowed';
import { createAdminClient } from '@/lib/supabase/admin';

const SERVICE_CATEGORY_WRITE_FIELDS = ['name', 'description', 'imageUrl', 'color'] as const;

export async function POST(request: NextRequest) {
  try {
    const supabase = await createServerClient();
    const profile = await getCallerProfile(supabase);

    if (!profile || !canManageSalon(profile.role)) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 403 });
    }

    const { category } = await request.json();
    const supabaseAdmin = createAdminClient();

    const { data, error: dbError } = await supabaseAdmin
      .from('service_categories')
      .insert({ ...pickAllowed(category, SERVICE_CATEGORY_WRITE_FIELDS), salon_id: profile.salon_id })
      .select()
      .single();

    if (dbError) throw dbError;

    await logActivity({
      salonId: profile.salon_id,
      actorId: profile.id,
      entityType: 'service_categories',
      entityId: data.id,
      action: 'create',
      changes: data,
      summary: `ha creato la categoria di servizi ${data.name ?? ''}`.trim(),
    });

    return NextResponse.json({ success: true, category: data });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Unknown error';
    console.error('Error creating service category:', error);
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}

/**
 * PATCH: update | archive | restore.
 *
 * Archive cascades: all services in the category are archived in the same request.
 * Restore does NOT un-archive services automatically — this preserves services
 * that were individually archived before the category was archived.
 */
export async function PATCH(request: NextRequest) {
  try {
    const supabase = await createServerClient();
    const profile = await getCallerProfile(supabase);

    if (!profile || !canManageSalon(profile.role)) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 403 });
    }

    const { id, action, category } = await request.json();
    const supabaseAdmin = createAdminClient();

    if (action === 'archive' || action === 'restore') {
      if (!id) {
        return NextResponse.json({ success: false, error: 'Invalid request' }, { status: 400 });
      }
      const ts = new Date().toISOString();
      const archived_at = action === 'archive' ? ts : null;

      const { error: dbError } = await supabaseAdmin
        .from('service_categories')
        .update({ archived_at })
        .eq('id', id)
        .eq('salon_id', profile.salon_id);
      if (dbError) throw dbError;

      // Cascade on archive only
      if (action === 'archive') {
        const { error: cascadeError } = await supabaseAdmin
          .from('services')
          .update({ archived_at: ts })
          .eq('category_id', id)
          .eq('salon_id', profile.salon_id)
          .is('archived_at', null);
        if (cascadeError) throw cascadeError;
      }

      await logActivity({
        salonId: profile.salon_id,
        actorId: profile.id,
        entityType: 'service_categories',
        entityId: id,
        action: 'update',
        summary: `ha ${action === 'archive' ? 'archiviato' : 'ripristinato'} una categoria di servizi`,
      });

      return NextResponse.json({ success: true });
    }

    // Update
    if (!id || !category) {
      return NextResponse.json({ success: false, error: 'Invalid request' }, { status: 400 });
    }
    const { data, error: dbError } = await supabaseAdmin
      .from('service_categories')
      .update(pickAllowed(category, SERVICE_CATEGORY_WRITE_FIELDS))
      .eq('id', id)
      .eq('salon_id', profile.salon_id)
      .select()
      .single();
    if (dbError) throw dbError;
    await logActivity({
      salonId: profile.salon_id,
      actorId: profile.id,
      entityType: 'service_categories',
      entityId: id,
      action: 'update',
      changes: pickAllowed(category, SERVICE_CATEGORY_WRITE_FIELDS),
      summary: `ha modificato la categoria di servizi ${data.name ?? ''}`.trim(),
    });
    return NextResponse.json({ success: true, category: data });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Unknown error';
    console.error('Error updating/archiving service category:', msg);
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const supabase = await createServerClient();
    const profile = await getCallerProfile(supabase);

    if (!profile || !canManageSalon(profile.role)) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 403 });
    }

    const { id } = await request.json();
    if (!id) {
      return NextResponse.json({ success: false, error: 'Category ID is required' }, { status: 400 });
    }

    const supabaseAdmin = createAdminClient();

    const { data: categoryToDelete } = await supabaseAdmin
      .from('service_categories')
      .select('name')
      .eq('id', id)
      .eq('salon_id', profile.salon_id)
      .single();

    // Deletes the services in the category too; appointments keep their lines.
    const { error: dbError } = await supabaseAdmin.rpc('delete_service_category', {
      p_salon_id: profile.salon_id,
      p_id: id,
    });
    if (dbError) throw dbError;

    await logActivity({
      salonId: profile.salon_id,
      actorId: profile.id,
      entityType: 'service_categories',
      entityId: id,
      action: 'delete',
      summary: (categoryToDelete as { name?: string } | null)?.name
        ? `ha eliminato la categoria di servizi ${(categoryToDelete as { name?: string }).name}`
        : 'ha eliminato una categoria di servizi',
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error deleting service category:', error);
    return NextResponse.json({ success: false, error: "Errore durante l'eliminazione." }, { status: 500 });
  }
}
