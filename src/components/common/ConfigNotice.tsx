import { config } from '../../lib/env';
import { Notice } from './ui';

/** Clear, non-crashing message when the build has no Supabase configuration. */
export function ConfigNotice() {
  if (config.configured) return null;
  return (
    <Notice tone="warning" title="Backend not configured yet">
      This site was built without its Supabase settings ({config.missing.join(', ')}). The organizer needs to set them
      — see the README section “Supabase setup”.
    </Notice>
  );
}
