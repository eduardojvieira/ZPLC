import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { Root } from './components/AppRoot.tsx';

const container = document.getElementById('root')!;
/** Exported so that a test can unmount the application it rendered. */
export const root = createRoot(container);

// The component gallery (UX-004) is a development-build page: `import.meta.env.DEV` is replaced by `false` in a
// production build, so the branch and the dynamic import below are removed from it (scripts/galleryBundle.test.ts).
if (import.meta.env.DEV && window.location.hash === '#ui-gallery') {
  void import('./ui/gallery/GalleryPage.tsx').then(({ GalleryPage }) => {
    root.render(
      <StrictMode>
        <GalleryPage />
      </StrictMode>,
    );
  });
} else {
  root.render(
    <StrictMode>
      <Root />
    </StrictMode>,
  );
}
