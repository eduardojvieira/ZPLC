import { t } from '../i18n';
import { isPlaceName } from './sharedByte';

const releaseAll = () => t('workbench.watch.releaseAll');
/** A byte that the board held before this session has no row of its own: only the release of all frees it. */
const place = (names: readonly string[]) => names.find(isPlaceName);

/** Why a variable that is released keeps its value: the force on `names` holds the same byte. */
export function stillHeldText(name: string, names: readonly string[]): string {
  const byte = place(names);
  return byte
    ? t('forceByte.stillHeldPlace', { name, names: byte, releaseAll: releaseAll() })
    : t('forceByte.stillHeld', { name, names: names.join(', ') });
}

/** Beside a variable that is held and was not forced. */
export function heldHintText(names: readonly string[]): string {
  const byte = place(names);
  return byte
    ? t('forceByte.heldPlaceHint', { names: byte, releaseAll: releaseAll() })
    : t('forceByte.heldHint', { names: names.join(', ') });
}

/** Beside the count of the forces, when one of them is such a byte. */
export function placeForceText(names: readonly string[]): string | null {
  const places = names.filter(isPlaceName);
  return places.length === 0 ? null : t('forceByte.place', { names: places.join(', '), releaseAll: releaseAll() });
}
