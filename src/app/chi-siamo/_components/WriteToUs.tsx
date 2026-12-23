'use client';

import { Button } from '@/lib/components/shared/ui/Button';
import { LUME_LEGAL } from '@/lib/const/legal';

/**
 * A client component because in development <Button asChild> drops a child
 * that comes from a server component. The address is the label, so it can be copied on a
 * computer with no mail program set up.
 */
export function WriteToUs() {
  return (
    <Button variant="primary" size="lg" asChild>
      <a href={`mailto:${LUME_LEGAL.supportEmail}`}>Scrivi a {LUME_LEGAL.supportEmail}</a>
    </Button>
  );
}
