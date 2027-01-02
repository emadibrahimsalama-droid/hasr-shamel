// The local test page for the quality section: the same screens, with the data
// layer replaced by an in-memory stand-in. Not part of the shipped app.
import { createRoot } from 'react-dom/client';
import './styles/app.css';
import { FileCard } from './ui/FileKit';
import { QualityView } from './components/QualityView';
import { BRAND } from './brand';

const consultant = new URLSearchParams(location.search).has('consultant');

function Test() {
  if (consultant) {
    return (
      <FileCard lang="ar" dir="rtl">
        <div className="hz-qc-shell">
          <div className="hz-qc-shell-head">
            <div className="hz-qc-shell-brand">
              <img src={BRAND.logo} alt={BRAND.logoAlt} width={200} height={126} />
              <span className="hz-qc-shell-title">قسم الجودة</span>
              <span className="hz-qc-shell-sub">{BRAND.company} · consultant@example.com</span>
            </div>
            <button type="button" className="hz-qc-shell-out">خروج</button>
          </div>
          <QualityView bare consultantOnly />
        </div>
      </FileCard>
    );
  }
  return <QualityView onClose={() => { /* the test page has nowhere to go */ }} />;
}

createRoot(document.getElementById('root') as HTMLElement).render(<Test />);
