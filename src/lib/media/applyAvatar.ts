import { useOperatorsStore } from '@/lib/stores/operators';
import { usePreferencesStore } from '@/lib/stores/preferences';
import { withPatch } from '@/lib/types/withPatch';
import { supabase } from '@/lib/supabase/client';

/**
 * Mirrors a portrait change into the client stores, the way the media route
 * wrote it: every operator row of the same person, and the signed-in user's
 * own profile (sidebar card, Profilo) when the portrait is theirs.
 */
export async function applyAvatarLocally(
  target: { operatorId?: string | null; userId?: string | null },
  url: string | null,
): Promise<void> {
  const { operatorId, userId } = target;
  useOperatorsStore.setState((s) => ({
    operators: s.operators.map((o) =>
      (userId && o.user_id === userId) || (operatorId && o.id === operatorId) ? withPatch(o, { avatar_url: url }) : o,
    ),
  }));

  const self = !userId && !operatorId;
  const { data: { user } } = await supabase.auth.getUser();
  if (user && (self || userId === user.id)) {
    usePreferencesStore.setState({ avatarUrl: url });
  }
}
