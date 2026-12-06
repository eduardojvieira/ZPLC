import App from '../App.tsx';
import { useT } from '../i18n';
import { PRODUCT_NAME } from '../productName.ts';
import { useIDEStore } from '../store/useIDEStore.ts';
import { LiveRegions } from '../ui';
import { ErrorBoundary } from './ErrorBoundary.tsx';

/** A failure outside the editor and the panels must never leave a blank window: retry, or close the project. */
export function Root() {
  const { t } = useT();
  return (
    <ErrorBoundary
      region={PRODUCT_NAME}
      fullWindow
      recovery={{
        label: t('errorBoundary.closeProject'),
        run: () => {
          useIDEStore.getState().closeProject({ discardUnsaved: true });
        },
      }}
    >
      <App />
      <LiveRegions />
    </ErrorBoundary>
  );
}
