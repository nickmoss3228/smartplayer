// The colour of the page behind everything, while a full-screen page is open.
//
// iOS 26 no longer reads <meta name="theme-color">. It paints the strip under the
// status bar in the background colour of <body>, and fades the top of the page into
// it. With the app's pale page colour behind a green player, that fade read as a
// milky vignette across the top. So a page with its own colour lends it to <html>
// and <body> while it is on screen. The meta tag is kept in step for the browsers
// that still use it.

import { useLayoutEffect } from 'react';

export function usePageTint(color: string) {
  useLayoutEffect(() => {
    const { documentElement: html, body } = document;
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    const before = { html: html.style.backgroundColor, body: body.style.backgroundColor, meta: meta?.content };
    html.style.backgroundColor = color;
    body.style.backgroundColor = color;
    // Resolved, because the tag cannot read a CSS variable.
    if (meta) meta.content = getComputedStyle(body).backgroundColor || color;
    return () => {
      html.style.backgroundColor = before.html;
      body.style.backgroundColor = before.body;
      if (meta && before.meta !== undefined) meta.content = before.meta;
    };
  }, [color]);
}
