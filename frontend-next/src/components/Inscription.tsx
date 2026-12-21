import { Link } from 'react-router-dom';
import { usePreferences } from '../context/PreferencesContext';
import { collectionName, type RawTerm } from '../lib/types';

type Props = {
  label: string;
  collection: string;
  token: Partial<RawTerm> & { name?: string };
  to?: string;
  from?: string;
};

export function Inscription({ label, collection, token, to, from }: Props) {
  const { lang } = usePreferences();
  const reading = token.pyLabel || token.py || token.pyAbbr;
  const alias = [token.en, token.name, token.cn].find(value => value && value !== label);
  const length = Array.from(label).length;
  const size = length < 3 ? 'large' : length < 6 ? 'medium' : length < 13 ? 'small' : 'long';
  const ink = (
    <div key={label} className="inscription__ink" data-size={size}>
      {to ? <strong>{label}</strong> : <h1>{label}</h1>}
    </div>
  );
  return (
    <div className="inscription">
      <div className="inscription__face">
        <div className="inscription__leaves" aria-hidden="true">
          {Array.from({ length: 7 }, (_, index) => <i className="jade-leaf" key={index} />)}
        </div>
        {to ? <Link to={to} state={{ from }}>{ink}</Link> : ink}
      </div>
      <div key={label} className="inscription__caption">
        <span>{collectionName(collection, lang)}</span>
        {reading && <p>{reading}</p>}
        {alias && <p>{alias}</p>}
      </div>
    </div>
  );
}
