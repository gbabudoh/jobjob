const { query } = require('../db');

/**
 * Phone notifications, delivered by Expo's push service through Apple and
 * Google. The wording carries no names, message text or outcomes: it passes
 * through those companies and shows on lock screens. `open` tells the app
 * which screen a tap goes to.
 */
const SEND_URL = 'https://exp.host/--/api/v2/push/send';
const RECEIPTS_URL = 'https://exp.host/--/api/v2/push/getReceipts';
const RECEIPT_WAIT_MS = 15 * 60 * 1000; // Expo's advice
const MAX_DEVICES = 20;

const NEWS = { title: 'News about your application', body: 'Open JOBJOB to see it.', open: 'chat' };
const KINDS = {
  message: { title: 'New message', body: 'You have a new message in JOBJOB.', open: 'chat' },
  reviewed: { title: 'Your CV was reviewed', body: 'An employer has looked at your application.', open: 'chat' },
  shortlisted: NEWS,
  interview: { title: 'Interview invite', body: 'Open JOBJOB to see the time and reply.', open: 'chat' },
  hired: NEWS,
  rejected: NEWS,
  interview_reply: { title: 'Interview reply', body: 'A candidate has answered your invite.', open: 'chat' },
  applied: { title: 'New applicant', body: 'Someone has applied to one of your roles.', open: 'applicant' },
  invited: { title: 'You are invited to apply', body: 'An employer would like you to apply for a role.', open: 'inbox' },
};

const post = async (url, body) => {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new Error(`Expo answered ${res.status}`);
  return (await res.json()).data;
};

const forget = (tokens) => query('DELETE FROM push_tokens WHERE token = ANY($1)', [tokens]);
const isGone = (result) => result?.status === 'error' && result.details?.error === 'DeviceNotRegistered';
const warn = (err) => console.warn('[push]', err.message);

/** Logs refusals (such as missing Apple or Google keys) and drops phones that are gone. */
async function settle(pairs) {
  for (const [, result] of pairs) {
    if (result?.status === 'error' && !isGone(result)) {
      console.warn('[push] refused:', result.details?.error || result.message);
    }
  }
  const gone = pairs.filter(([, result]) => isGone(result)).map(([token]) => token);
  if (gone.length) await forget(gone);
}

async function send(userId, kind, applicationId) {
  const { rows } = await query(
    `SELECT p.token FROM push_tokens p JOIN users u ON u.id = p.user_id
      WHERE p.user_id = $1 AND u.status = 'active'
      ORDER BY p.updated_at DESC LIMIT ${MAX_DEVICES}`,
    [userId]
  );
  if (!rows.length) return;

  const { title, body, open } = KINDS[kind];
  const tokens = rows.map((r) => r.token);
  const tickets = await post(
    SEND_URL,
    tokens.map((to) => ({ to, title, body, sound: 'default', priority: 'high', channelId: 'default', data: { open, applicationId } }))
  );
  await settle(tokens.map((token, i) => [token, tickets[i]]));

  // A ticket only means Expo has it. Whether the phone still exists comes later.
  const sent = tokens.map((token, i) => [token, tickets[i]?.id]).filter(([, id]) => id);
  if (!sent.length) return;
  setTimeout(() => {
    post(RECEIPTS_URL, { ids: sent.map(([, id]) => id) })
      .then((receipts) => settle(sent.map(([token, id]) => [token, receipts[id]])))
      .catch(warn);
  }, RECEIPT_WAIT_MS).unref();
}

/**
 * Notifies a user's phones. Never waits and never fails the caller: the inbox
 * is the record, and this only points to it. Call it after the change is saved.
 */
function pushTo(userId, kind, applicationId) {
  send(userId, kind, applicationId).catch(warn);
}

module.exports = { pushTo };
