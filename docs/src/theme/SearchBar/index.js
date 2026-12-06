import { useEffect, useRef } from 'react';
import { translate } from '@docusaurus/Translate';
import SearchBar from '@theme-original/SearchBar';

// The search plugin translates the placeholder of its box but writes the box's accessible name as a fixed English
// "Search". The wrapper gives the box the same translated label (docs/i18n/es/code.json), so a screen reader hears the
// language of the page.
export default function SearchBarWrapper(props) {
  const ref = useRef(null);
  const label = translate({ id: 'theme.SearchBar.label', message: 'Search' });
  useEffect(() => {
    ref.current?.querySelector('input.navbar__search-input')?.setAttribute('aria-label', label);
    // React leaves an attribute alone while its prop does not change, so the label set here stays
  }, [label]);
  return (
    <div ref={ref} style={{ display: 'contents' }}>
      <SearchBar {...props} />
    </div>
  );
}
