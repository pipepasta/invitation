import { confirmRoute } from '../../../../src/admin/confirm';

// /admin/invitations/:id/regenerate, /archive and /restore: a page that explains, then the form that does it.
export const { GET, POST } = confirmRoute('invitation');
