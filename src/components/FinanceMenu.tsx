// الإدارة المالية: the three money screens behind one button.
//
// The row above the takeoff carried a button per screen, and on a narrow phone
// with a large system font that row could not hold them. Now the row carries
// three: المخازن، الإدارة المالية، حسابي — and this sheet holds the screens that
// belong together. The screens themselves are the same, with the same names.

import { useState } from 'react';

export interface FinanceItem {
  key: string;
  label: string;
  hint: string;
  onOpen: () => void;
}

export function FinanceMenu({ items }: { items: FinanceItem[] }) {
  const [open, setOpen] = useState(false);

  return (
    <div className="hz-finance">
      <button
        type="button"
        className={open ? 'hz-store-btn is-open' : 'hz-store-btn'}
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-haspopup="menu"
      >
        الإدارة المالية
      </button>

      {open && (
        <>
          <div className="hz-finance-scrim" onClick={() => setOpen(false)} />
          <div className="hz-finance-sheet" role="menu" aria-label="الإدارة المالية">
            <div className="hz-finance-head">
              <span className="hz-finance-title">الإدارة المالية</span>
              <button type="button" className="hz-finance-close" onClick={() => setOpen(false)}>
                إغلاق
              </button>
            </div>
            {items.map((item) => (
              <button
                key={item.key}
                type="button"
                className="hz-finance-item"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  item.onOpen();
                }}
              >
                <span className="hz-finance-item-label">{item.label}</span>
                <span className="hz-finance-item-hint">{item.hint}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
