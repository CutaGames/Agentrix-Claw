/**
 * Mobile audit M-07: plan a time together, ask around and find someone through friends sit at the top of the twin page
 * instead of rows 9 to 11. Each needs its build switch first; then one read of its list decides, because the routes
 * answer 404 while the server switch is off or the person is outside the cohort, and an entry that opens on "not
 * available" is worse than none.
 */
export type TwinSocialKey = 'huddle' | 'ask' | 'find';

/**
 * Whether an entry stays after its list could not be read. `not_found` is the server switch (or the cohort) and
 * `no_session` a phone without an account; any other failure keeps the entry, and the page says what went wrong.
 */
export function twinSocialShownAfter(error: unknown): boolean {
  const failure = error && typeof error === 'object' && 'failure' in error ? (error as { failure: unknown }).failure : null;
  return failure !== 'not_found' && failure !== 'no_session';
}
