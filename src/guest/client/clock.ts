// The time the page goes by: the real one, or the one an admin's preview asked for, running on from there.
const pretended = document.documentElement.dataset.now;
const ahead = pretended ? Date.parse(pretended) - Date.now() : 0;

export const now = () => new Date(Date.now() + ahead);
