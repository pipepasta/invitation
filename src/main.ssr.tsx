import { defineRender } from 'void';
import { receiveReply, showInvitation } from './guest/guest';
import { showNotice } from './guest/notice';

const GUEST_PAGE = /^\/i\/([A-Za-z0-9_-]+)$/;
const GUEST_REPLY = /^\/i\/([A-Za-z0-9_-]+)\/rsvp$/;

// Every request that no route matches lands here, whatever its method: the guest page at /i/:token,
// its reply card's POST (here rather than in routes/, because answering it may draw the whole page,
// which needs the asset tags), and the closed garden for everything else, which is a 404 unless it
// is "/". An unknown or archived token gets the same 404 page, so the response says nothing about why.
export default defineRender(async (c, assetTags) => {
  const { method, path } = c.req;
  const pageToken = GUEST_PAGE.exec(path)?.[1];
  const replyToken = GUEST_REPLY.exec(path)?.[1];
  const response =
    pageToken && (method === 'GET' || method === 'HEAD')
      ? await showInvitation(c, assetTags, pageToken)
      : replyToken && method === 'POST'
        ? await receiveReply(c, assetTags, replyToken)
        : null;
  if (response) return response;
  return showNotice(c, path === '/' ? 'home' : 'notFound');
});
