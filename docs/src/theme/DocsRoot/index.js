import Head from '@docusaurus/Head';
import inter from '@site/static/fonts/Inter-Variable-wght400-700-latin.woff2';
import DocsRoot from '@theme-original/DocsRoot';

// The font of the text is asked for with the page and not once the style sheet names it. It is there when the text is first drawn, or
// soon after: a title or a first paragraph that takes one line less in it than in its fallback would move the whole page.
export default function DocsRootWrapper(props) {
  return (
    <>
      <Head>
        <link rel="preload" as="font" type="font/woff2" href={inter} crossOrigin="anonymous" />
      </Head>
      <DocsRoot {...props} />
    </>
  );
}
