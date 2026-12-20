import { Icon } from './Icon';
import { usePreferences } from '../context/PreferencesContext';

export function LoadingView() {
  const { t } = usePreferences();
  return (
    <div className="frame">
      <div className="state-page state-page--loading" role="status" aria-live="polite">
        <div className="state-scan" aria-hidden="true" />
        <p className="state-title">{t('common.loading')}</p>
      </div>
    </div>
  );
}

export function ErrorView({ onRetry, message }: { onRetry: () => void; message?: string }) {
  const { t } = usePreferences();
  return (
    <div className="frame">
      <div className="state-page state-page--error" role="alert">
        <p className="state-title">{t('load.dataError')}</p>
        <p className="state-hint">{message || t('load.dataErrorHint')}</p>
        <button type="button" className="btn btn--outline" onClick={onRetry}>
          <Icon name="rotateCcw" size={15} />
          {t('common.retry')}
        </button>
      </div>
    </div>
  );
}

export function EmptyLine({ children }: { children: string }) {
  return <p className="state-inline">{children}</p>;
}
