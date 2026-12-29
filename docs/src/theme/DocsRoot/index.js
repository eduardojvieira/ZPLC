import inter from '@site/static/fonts/Inter-Variable-wght400-700-latin.woff2';
import DocsRoot from '@theme-original/DocsRoot';
import { preload } from 'react-dom';

// The font of the text is asked for with the page and not once the style sheet names it. It is there when the text is first drawn, or
// soon after: a title or a first paragraph that takes one line less in it than in its fallback would move the whole page.
export default function DocsRootWrapper(props) {
  preload(inter, { as: 'font', type: 'font/woff2', crossOrigin: 'anonymous' });
  return <DocsRoot {...props} />;
}
