import React, { useEffect, useState } from 'react';
import { useTheme } from '../theme/theme';
import { CATALOG_ENTRY_CONFIG, type CatalogLocale } from '../config/CatalogEntryConfig';
import { STORAGE_API_BASE } from '../config/apiConfig';
import { fetchFacets, type ContentLanguageFacet } from '../data/ProductRepository';
import { readCatalogQuery, writeCatalogUrl } from '../utils/catalogEntryUrl';
import './CatalogEntry.css';

type Props = {
  children: (context: { locale: CatalogLocale; requestLanding: () => void }) => React.ReactNode;
};

const uiText = {
  de: { language: 'Sprache wählen', retry: 'Erneut versuchen', loading: 'Sprachen werden geladen…' },
  en: { language: 'Choose your language', retry: 'Try again', loading: 'Loading languages…' },
};

function languageName(locale: string): string {
  try {
    return new Intl.DisplayNames([locale], { type: 'language' }).of(locale) ?? locale;
  } catch {
    return locale;
  }
}

/**
 * Sprache waehlen heisst: von vorne beginnen (owner 2026-09-22). Wer aus dem
 * Vollmodus ueber "Catalog" auf die Startseite zurueckgeht, soll danach
 * wieder die gefuehrte Auswahl bekommen — nicht erneut den ganzen Katalog.
 * Die Flow-Variante wird beim Bootstrap gelesen (main.tsx), deshalb ist das
 * Zuruecksetzen ein Seitenaufruf und kein Zustandswechsel.
 */
function selectLanguage(locale: string): void {
  const url = new URL(window.location.href);
  if (url.searchParams.has('flow')) {
    url.searchParams.delete('flow');
    url.searchParams.set('lang', locale);
    for (const key of ['brand', 'sport', 'category']) url.searchParams.delete(key);
    window.location.assign(`${url.pathname}${url.search}`);
    return;
  }
  writeCatalogUrl({ lang: locale }, 'push');
}

export const CatalogLanguageGate: React.FC<Props> = ({ children }) => {
  const theme = useTheme();
  const [languages, setLanguages] = useState<ContentLanguageFacet[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [, setLocationVersion] = useState(0);

  useEffect(() => {
    const onLocationChange = () => setLocationVersion(version => version + 1);
    window.addEventListener('popstate', onLocationChange);
    window.addEventListener('cataloglocationchange', onLocationChange);
    return () => {
      window.removeEventListener('popstate', onLocationChange);
      window.removeEventListener('cataloglocationchange', onLocationChange);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    setError(null);
    fetchFacets()
      .then(facets => {
        if (!cancelled) setLanguages(facets.content_languages ?? []);
      })
      .catch(reason => {
        if (!cancelled) setError(reason instanceof Error ? reason.message : 'Could not load languages.');
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => { cancelled = true; };
  }, [reloadKey]);

  const requestedLocale = readCatalogQuery(window.location.href).lang;
  const selectedLanguage = languages.find(language => language.locale === requestedLocale && language.available);

  useEffect(() => {
    if (!isLoading && requestedLocale && !selectedLanguage) {
      writeCatalogUrl({ lang: null, brand: null, sport: null, category: null }, 'replace');
    }
  }, [isLoading, requestedLocale, selectedLanguage]);

  if (isLoading) {
    return <main className="pf-catalog-entry pf-catalog-entry-state"><p>{uiText.en.loading}</p></main>;
  }

  if (error) {
    return (
      <main className="pf-catalog-entry pf-catalog-entry-state" role="alert">
        <div><p>{error}</p><button type="button" onClick={() => setReloadKey(key => key + 1)}>{uiText.en.retry}</button></div>
      </main>
    );
  }

  if (selectedLanguage) {
    return <>{children({
      locale: selectedLanguage.locale,
      requestLanding: () => writeCatalogUrl({ lang: null, brand: null, sport: null, category: null }),
    })}</>;
  }

  const landingMedia = CATALOG_ENTRY_CONFIG.landing;
  const mediaFormat = landingMedia.mode === 'video' ? 'mp4' : landingMedia.mode === 'logo' ? 'png' : 'webp';
  const mediaUrl = landingMedia.url ?? (landingMedia.storageId
    ? `${STORAGE_API_BASE}/storage/media/${landingMedia.storageId}?format=${mediaFormat}`
    : null);

  return (
    <main className="pf-catalog-entry pf-catalog-landing">
      {landingMedia.mode === 'image' && mediaUrl && (
        <img className="pf-catalog-landing-media" src={mediaUrl} alt="" style={{ objectPosition: landingMedia.position ?? 'center' }} />
      )}
      {landingMedia.mode === 'video' && mediaUrl && (
        <video className="pf-catalog-landing-media" src={mediaUrl} autoPlay loop muted playsInline />
      )}
      <div className="pf-catalog-landing-shade" />
      <div className="pf-catalog-landing-content">
        {/* Gravity-Sports-Group-Logo 2026 (Sonja Goldmann, 2026-10-01). Quelle:
            GSG-Mediaportal, „Gravity Sports Group Logo 2026 POS 2 RGB NEG.pdf“,
            die helle Fassung für den dunklen Grund. */}
        <img
          className="pf-catalog-wordmark-logo"
          src={theme.groupLogo}
          alt="Gravity Sports Group"
          width={5042}
          height={1123}
        />
        <div className="pf-catalog-landing-copy">
          <h1>Catalog {CATALOG_ENTRY_CONFIG.year}</h1>
        </div>
        <section className="pf-catalog-language-panel" aria-labelledby="catalog-language-title">
          <h2 id="catalog-language-title" className="pf-catalog-language-title">{uiText.en.language}</h2>
          <div className="pf-catalog-language-list">
            {languages.map(language => (
              <button
                type="button"
                className="pf-catalog-language"
                key={language.locale}
                disabled={!language.available}
                onClick={() => selectLanguage(language.locale)}
                title={`${Math.round(language.category_coverage * 100)}% categories · ${Math.round(language.product_coverage * 100)}% products`}
              >
                {languageName(language.locale)}
              </button>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
};
