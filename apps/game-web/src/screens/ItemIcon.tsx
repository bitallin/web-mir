import type { ItemKind, ItemQuality } from '@web-legend/contracts';
import type { JSX } from 'react';

import { assetManifest, ITEM_ICON_ATLAS_URL } from '../game/mapCatalog';
import { itemIconFrame, itemIconStyle } from '../lib/itemIcons';

/** Shared atlas icon used by the bag, shop, drops and auction house. */
export function ItemIcon({
  templateId,
  kind,
  quality,
}: {
  templateId: string;
  kind?: ItemKind;
  quality?: ItemQuality;
}): JSX.Element {
  const rare = quality === 'rare';
  return (
    <span
      className={`item-icon${rare ? ' item-icon-rare' : ''}`}
      data-testid="item-icon"
      data-frame={itemIconFrame(assetManifest.itemIcons, templateId, kind)}
      style={itemIconStyle(ITEM_ICON_ATLAS_URL, assetManifest.itemIcons, templateId, kind)}
      role="img"
      aria-label="物品图标"
    />
  );
}
