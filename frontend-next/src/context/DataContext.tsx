import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { fetchAtlasSources } from '../lib/api';
import { compileAtlas, loadSampleAtlas, sampleSources } from '../lib/library';
import type { AtlasData } from '../lib/types';
import { useAuth } from './AuthContext';
import { usePreferences } from './PreferencesContext';

type DataStatus = 'loading' | 'ready' | 'error';
type DataSource = 'none' | 'api' | 'sample';

interface DataValue {
  data: AtlasData | null;
  status: DataStatus;
  source: DataSource;
  switching: boolean;
  actionError: string;
  switchEra: (era: number) => Promise<void>;
  retry: () => Promise<void>;
  clearActionError: () => void;
}

const DataContext = createContext<DataValue | null>(null);

function storedEra(): number {
  try {
    const raw = localStorage.getItem('atlas.era');
    if (!raw) return 0;
    const value = JSON.parse(raw);
    return value === 1 || value === 2 ? value : 0;
  } catch {
    return 0;
  }
}

function storeEra(era: number): void {
  try {
    localStorage.setItem('atlas.era', JSON.stringify(era));
  } catch {
    /* noop */
  }
}

export function DataProvider({ children }: { children: ReactNode }) {
  const { mode } = useAuth();
  const { t } = usePreferences();
  const [data, setData] = useState<AtlasData | null>(null);
  const [status, setStatus] = useState<DataStatus>('loading');
  const [source, setSource] = useState<DataSource>('none');
  const [switching, setSwitching] = useState(false);
  const [actionError, setActionError] = useState('');
  const requestRef = useRef(0);
  const mountedRef = useRef(true);
  const tRef = useRef(t);
  tRef.current = t;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const loadSample = useCallback((notice = '') => {
    try {
      const sampled = loadSampleAtlas();
      setData(sampled);
      setSource('sample');
      setStatus('ready');
      if (notice) setActionError(notice);
    } catch (error) {
      setStatus('error');
      setActionError(error instanceof Error ? error.message : '');
    }
  }, []);

  const loadFromApi = useCallback(async (era: number, initial: boolean) => {
    const requestId = ++requestRef.current;
    const controller = new AbortController();

    if (initial) {
      setStatus('loading');
      setActionError('');
    } else {
      setSwitching(true);
      setActionError('');
    }

    try {
      const bundle = await fetchAtlasSources(era, controller.signal);
      if (!mountedRef.current || requestId !== requestRef.current) return;
      const compiled = compileAtlas({ ...bundle, compression: sampleSources.compression }, false, era);
      setData(compiled);
      setSource('api');
      setStatus('ready');
      setSwitching(false);
      storeEra(era);
    } catch {
      if (!mountedRef.current || requestId !== requestRef.current) return;
      if (initial) {
        loadSample();
      } else {
        setSwitching(false);
        setActionError(tRef.current('error.eraSwitch'));
      }
    }
  }, [loadSample]);

  useEffect(() => {
    if (mode === 'preview') {
      setActionError('');
      loadSample();
      return;
    }
    if (mode === 'signedIn') {
      void loadFromApi(storedEra(), true);
    }
  }, [mode, loadSample, loadFromApi]);

  const retry = useCallback(async () => {
    if (mode === 'preview') {
      loadSample();
      return;
    }
    await loadFromApi(storedEra(), true);
  }, [mode, loadFromApi, loadSample]);

  const switchEra = useCallback(async (era: number) => {
    if (mode !== 'signedIn' || source !== 'api' || switching || data?.era === era) return;
    await loadFromApi(era, false);
  }, [mode, source, switching, data?.era, loadFromApi]);

  const clearActionError = useCallback(() => setActionError(''), []);

  const value = useMemo<DataValue>(
    () => ({ data, status, source, switching, actionError, switchEra, retry, clearActionError }),
    [data, status, source, switching, actionError, switchEra, retry, clearActionError],
  );

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}

export function useData(): DataValue {
  const value = useContext(DataContext);
  if (!value) throw new Error('useData must be used inside DataProvider');
  return value;
}
