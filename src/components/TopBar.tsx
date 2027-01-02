// شريط الأزرار العلوي: the row above the takeoff that opens the other screens.
//
// It used to be one line that had to fit, so on a narrow phone with a large
// system font the first and last buttons were cut off at the edges. Now it holds
// four buttons that always fit: الجودة، المخازن، الإدارة المالية، حسابي — and the
// money screens sit inside الإدارة المالية. On a very narrow screen with a large
// font the row wraps rather than cutting anything off.
//
// الجودة carries the count of notices nobody has read yet, so a request that
// came back from the consultant is visible without opening the section.

import type { ReactNode } from 'react';
import { FinanceMenu, type FinanceItem } from './FinanceMenu';

export function TopBar({
  store,
  finance,
  quality,
  account,
}: {
  store?: { onOpen: () => void };
  finance?: FinanceItem[];
  quality?: { onOpen: () => void; unread: number };
  account: ReactNode;
}) {
  return (
    <div className="hz-topbar">
      {quality && (
        <button type="button" className="hz-store-btn hz-quality-btn" onClick={quality.onOpen}>
          الجودة
          {quality.unread > 0 && <span className="hz-quality-badge">{quality.unread}</span>}
        </button>
      )}
      {store && (
        <button type="button" className="hz-store-btn" onClick={store.onOpen}>
          المخازن
        </button>
      )}
      {finance && finance.length > 0 && <FinanceMenu items={finance} />}
      <div className="hz-topbar-account">{account}</div>
    </div>
  );
}
