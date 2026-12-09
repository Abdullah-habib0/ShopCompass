import 'server-only';

/** Restricts post-sign-in navigation to supported storefront paths. */
export function safeCustomerDestination(value: unknown) {
  const allowed = /^\/(?:orders(?:\/SCP?-\d{6}-\d{4}|\?view=(?:orders|warehouse|parcels))?|favorites|shipping-estimator(?:\?order=SC-\d{6}-\d{4})?|products\/[a-z0-9]+(?:-[a-z0-9]+)*)$/i;
  return typeof value === 'string' && value.length <= 165 && allowed.test(value) ? value : '/orders';
}
