/** The parts of expo's PermissionResponse a camera page decides on. */
export interface CameraPermissionLike {
  granted: boolean;
  canAskAgain: boolean;
  status: string;
}

/**
 * What a camera page can offer: still reading the permission, the camera itself, a button that asks, or a button to
 * system settings. Android stops showing the dialog after the second "Don't allow" (iOS after the first); from then on
 * only system settings can turn the camera on, and asking again just returns the same answer with nothing on screen.
 */
export type CameraAccess = 'checking' | 'granted' | 'ask' | 'settings';

export function cameraAccess(permission: CameraPermissionLike | null | undefined): CameraAccess {
  if (!permission) return 'checking';
  if (permission.granted) return 'granted';
  return permission.canAskAgain ? 'ask' : 'settings';
}

/** A page asks on its own only when the camera was never asked for; after a "Don't allow" it waits for the button. */
export function askCameraOnOpen(permission: CameraPermissionLike | null | undefined): boolean {
  return !!permission && !permission.granted && permission.canAskAgain && permission.status === 'undetermined';
}
