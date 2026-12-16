import { confirmRoute } from '../../../../../../src/admin/confirm';

// /admin/invitations/:id/guests/:guestId/archive and /restore.
export const { GET, POST } = confirmRoute('guest');
