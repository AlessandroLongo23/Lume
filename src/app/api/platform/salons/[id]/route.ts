import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/gateway/requireAdmin';
import { deleteSalon } from '@/lib/server/deleteSalonCascade';
import { createAdminClient } from '@/lib/supabase/admin';

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const guard = await requireAdmin();
  if (guard.response) return guard.response;

  const { id } = await params;
  const body = await request.json().catch(() => ({}));

  const patch: Record<string, unknown> = {};
  if (typeof body.name === 'string') {
    const name = body.name.trim();
    if (!name) return NextResponse.json({ error: 'Nome mancante' }, { status: 400 });
    patch.name = name;
  }
  if (typeof body.is_test === 'boolean') {
    patch.is_test = body.is_test;
  }
  if (Object.keys(patch).length === 0) {
    return NextResponse.json({ error: 'Nessun campo da aggiornare' }, { status: 400 });
  }

  const supabaseAdmin = createAdminClient();
  const { error } = await supabaseAdmin.from('salons').update(patch).eq('id', id);
  if (error) {
    console.error('Platform salon update failed:', error);
    return NextResponse.json({ error: 'Aggiornamento fallito' }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const guard = await requireAdmin();
  if (guard.response) return guard.response;

  const { id } = await params;
  const admin = createAdminClient();

  try {
    const { data: salon, error: salonErr } = await admin
      .from('salons')
      .select('name')
      .eq('id', id)
      .single();
    if (salonErr || !salon) {
      return NextResponse.json({ error: 'Salone non trovato' }, { status: 404 });
    }

    const body = await request.json().catch(() => ({}));
    const confirmedName = typeof body.confirmed_name === 'string' ? body.confirmed_name : '';
    if (salon.name !== confirmedName) {
      return NextResponse.json({ error: 'Il nome del salone non corrisponde' }, { status: 400 });
    }

    await deleteSalon(admin, id);

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('Platform salon delete failed:', error);
    return NextResponse.json({ error: 'Eliminazione fallita. Riprova.' }, { status: 500 });
  }
}
