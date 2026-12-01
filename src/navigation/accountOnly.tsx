/**
 * Pages that work with the person's account are not opened for a guest (「先逛逛」); the guest gets
 * SignInRequired instead (mobile audit Q-6, Q-10, D-6). The page itself is not mounted, so it sends nothing.
 *
 * A stack passes `screenLayout={accountOnlyLayout([...])}`. A screen with its own `layout` (the tab home pages use
 * tabPageLayout) does not get this one: React Navigation takes the screen's `layout` first.
 */
import React from 'react';
import { useAuthStore } from '../stores/authStore';
import { SignInRequired } from '../components/SignInRequired';

export function AccountOnly({ children }: { children: React.ReactNode }) {
  const signedIn = useAuthStore((state) => state.isAuthenticated);
  return signedIn ? <>{children}</> : <SignInRequired />;
}

/** Every screen of the stack needs an account except the ones named here. */
export function accountOnlyLayout(openToGuests: readonly string[]) {
  return ({ route, children }: { route: { name: string }; children: React.ReactElement }) =>
    openToGuests.includes(route.name) ? children : <AccountOnly>{children}</AccountOnly>;
}
