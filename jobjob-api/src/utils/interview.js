const { str } = require('./validate');

const MODES = ['in_person', 'phone', 'video'];
const YEAR_MS = 365 * 86400000;

/** A web address with http(s) and a real host, or null. Adds https:// if missing. */
function webLink(value) {
  const text = /^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `https://${value}`;
  try {
    const url = new URL(text);
    return /^https?:$/.test(url.protocol) && url.hostname.includes('.') ? url.href : null;
  } catch {
    return null;
  }
}

/** Checks an employer's interview form. Returns { error } or { interview }. */
function readInterview(body) {
  const { starts_at, mode } = body;
  const at = typeof starts_at === 'string' ? new Date(starts_at).getTime() : NaN;
  if (Number.isNaN(at)) return { error: 'Choose a day and time.' };
  if (at <= Date.now()) return { error: 'Choose a time in the future.' };
  if (at > Date.now() + YEAR_MS) return { error: 'Choose a time within the next year.' };
  if (!MODES.includes(mode)) return { error: 'Choose in person, phone or video.' };

  if (body.place && !str(body.place, 500)) return { error: 'That address or link is too long.' };
  if (body.note && !str(body.note, 1000)) return { error: 'Notes can be up to 1000 characters.' };
  let place = str(body.place, 500);
  if (mode === 'in_person' && !place) return { error: 'Add the address, so they know where to go.' };
  if (mode === 'video') {
    place = place && webLink(place);
    if (!place || place.length > 500) return { error: 'Add the link to the video call.' };
  }
  return {
    interview: { starts_at: new Date(at).toISOString(), mode, place: mode === 'phone' ? null : place, note: str(body.note, 1000) },
  };
}

module.exports = { readInterview };
