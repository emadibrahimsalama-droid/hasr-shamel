// شريط الأزرار العلوي: the row above the takeoff that opens the other screens.
//
// It used to be one line that had to fit, so on a narrow phone with a large
// system font the first and last buttons were cut off at the edges. Now it holds
// three buttons that always fit: المخازن، الإدارة المالية، حسابي — and the money
// screens sit inside الإدارة المالية. On a very narrow screen with a large font
// the row wraps rather than cutting anything off.

import type { ReactNode } from 'react';
import { FinanceMenu, type FinanceItem } from './FinanceMenu';

export function TopBar({
  store,
  finance,
  account,
}: {
  store?: { onOpen: () => void };
  finance?: FinanceItem[];
  account: ReactNode;
}) {
  return (
    <div className="hz-topbar">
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
