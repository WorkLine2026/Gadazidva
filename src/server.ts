import {
  AngularNodeAppEngine,
  createNodeRequestHandler,
  isMainModule,
  writeResponseToNodeResponse,
} from '@angular/ssr/node';
import express from 'express';
import { join } from 'node:path';
import { CONTENT_UPDATED, LANDING_PAGES } from './app/seo/seo-pages.data';
import { SITE_URL } from './app/seo/seo.config';

const browserDistFolder = join(import.meta.dirname, '../browser');

const app = express();

// SEO/SSR — production დომენი + Vercel-ის preview დომენები ერთ სიაშია,
// NODE_ENV-ზე დამოკიდებული ლოგიკის გარეშე (Vercel ყოველთვის production-ს აყენებს)
const angularApp = new AngularNodeAppEngine({
  allowedHosts: [
    'ggzavna.ge',
    'www.ggzavna.ge',
    '*.vercel.app', // Vercel-ის ავტომატური preview/production domain-ები
    'localhost:4000', // ლოკალური ტესტირებისთვის
  ],
  trustProxyHeaders: true, // Vercel-ის proxy-ს უკან x-forwarded-host სწორად წაიკითხოს
});

// sitemap.xml: მხოლოდ რეალური, საჯარო, ინდექსირებადი გვერდები
// ('/home' არ შედის, რადგან '/'-ის დუბლიკატია)
const STATIC_PATHS = ['/', '/howtowork', '/rules', '/support'];

app.get('/sitemap.xml', (_req, res) => {
  const paths = [...STATIC_PATHS, ...LANDING_PAGES.map((p) => `/${p.slug}`)];
  const urls = paths
    .map(
      (p) => `  <url>
    <loc>${SITE_URL}${p}</loc>
    <lastmod>${CONTENT_UPDATED}</lastmod>
  </url>`,
    )
    .join('\n');

  res.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>`);
});

app.use(
  express.static(browserDistFolder, {
    maxAge: '1y',
    index: false,
    redirect: false,
  }),
);

app.use((req, res, next) => {
  angularApp
    .handle(req)
    .then((response) => (response ? writeResponseToNodeResponse(response, res) : next()))
    .catch(next);
});

if (isMainModule(import.meta.url) || process.env['pm_id']) {
  const port = process.env['PORT'] || 4000;
  app.listen(port, (error) => {
    if (error) {
      throw error;
    }

    console.log(`Node Express server listening on http://localhost:${port}`);
  });
}

export const reqHandler = createNodeRequestHandler(app);