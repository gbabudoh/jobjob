import * as WebBrowser from 'expo-web-browser';
import * as Linking from 'expo-linking';
import api from '../api/client';

/** Reads the listing allowance out of GET /employer/jobs. */
export function toAllowance(data) {
  const cap = data.job_listing_cap ?? 2;
  const used = data.free_listings_used ?? 0;
  return {
    cap,
    used,
    freeRemaining: data.free_remaining ?? Math.max(0, cap - used),
    paidCredits: data.paid_listing_credits ?? 0,
    price: Number(data.listing_price_gbp ?? 4.99).toFixed(2),
    days: data.listing_days || 30,
  };
}

export const mustPay = (a) => Boolean(a) && a.freeRemaining <= 0 && a.paidCredits <= 0;

/** One sentence on what the next listing will cost. */
export function allowanceText(a) {
  if (a.freeRemaining > 0) return `${a.freeRemaining} of ${a.cap} free listings left. After that, £${a.price} each.`;
  if (a.paidCredits > 0) return `${a.paidCredits} paid listing${a.paidCredits === 1 ? '' : 's'} ready to use.`;
  return `Your ${a.cap} free listings are used. Each new listing is £${a.price} for ${a.days} days.`;
}

/**
 * Buys one listing credit through Stripe Checkout.
 * Resolves false if the employer backs out, true once the credit is added.
 */
export async function buyListingCredit() {
  const returnUrl = Linking.createURL('stripe-return');
  const { data: checkout } = await api.post('/employer/credits/checkout', { return_url: returnUrl });
  const result = await WebBrowser.openAuthSessionAsync(checkout.url, returnUrl);
  if (result.type !== 'success' || !result.url?.includes('stripe_status=success')) return false;
  await api.post('/employer/credits/verify', { session_id: checkout.sessionId });
  return true;
}
