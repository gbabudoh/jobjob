/** First match wins, so the more specific trades come before the broad ones. */
const ICONS = [
  [/health|medical|nurs|care/, 'medkit-outline'],
  [/hospitality|food/, 'restaurant-outline'],
  [/retail|sales|market/, 'cart-outline'],
  [/construction|trade|engineer/, 'construct-outline'],
  [/educat|teach/, 'school-outline'],
  [/tech|software|\bit\b/, 'laptop-outline'],
  [/transport|driv|logistic/, 'car-outline'],
  [/finance|account/, 'cash-outline'],
  [/admin|customer/, 'headset-outline'],
];

export function categoryIcon(name = '') {
  const match = ICONS.find(([pattern]) => pattern.test(name.toLowerCase()));
  return match ? match[1] : 'briefcase-outline';
}
