import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { UtilityBar } from '../components/UtilityBar';
import { usePreferences } from '../context/PreferencesContext';

export function NotFoundPage() {
  const { t } = usePreferences();

  useEffect(() => {
    document.title = t('notFound.title');
  }, [t]);

  return (
    <div className="notfound-page">
      <div className="frame notfound-page__inner">
        <header className="notfound-page__top">
          <Link to="/roster">{t('nav.character')}</Link>
          <UtilityBar showAccount={false} />
        </header>
        <div className="notfound-page__body">
          <p className="notfound-page__code" aria-hidden="true">404</p>
          <h1>{t('notFound.title')}</h1>
          <Link className="btn btn--solid" to="/roster">
            {t('notFound.back')}
          </Link>
        </div>
      </div>
    </div>
  );
}
