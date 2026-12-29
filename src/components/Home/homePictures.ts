// components/Home/homePictures.ts: pictures of the home and of what the shop sells for it.
//
// All taken from the 3D itself on the dev page /shop-pictures (pages/ShopPictures.tsx).
import type { HouseState } from '@api/house';
import houseRoom from '../../assets/house/house_room.webp';

const PICTURES = import.meta.glob<string>('../../assets/house/shop/*.webp', { eager: true, import: 'default', query: '?url' });

/** A thing from the shop (api/houseShop.ts), by its id. */
export const shopPictureUrl = (id: string): string | null => PICTURES[`../../assets/house/shop/${id}.webp`] ?? null;

/** The room behind him on the hub: how far his cabin has got, or the furnished one. */
export function homePictureUrl(house: Pick<HouseState, 'placed'> | null | undefined): string {
  const placed = house?.placed;
  if (!placed || placed.home !== 'cabin') return houseRoom;
  const name = placed.heat === 'fireplace' ? null : placed.heat === 'stove' ? 'room_stove' : 'cabin';
  return (name && shopPictureUrl(name)) || houseRoom;
}
