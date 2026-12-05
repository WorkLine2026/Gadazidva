import { RenderMode, ServerRoute } from '@angular/ssr';
import { LANDING_PAGES } from './seo/seo-pages.data';

const landingServerRoutes: ServerRoute[] = LANDING_PAGES.map((p) => ({
  path: p.slug,
  renderMode: RenderMode.Prerender,
}));

export const serverRoutes: ServerRoute[] = [
  // დეტალური გვერდები: რენდერდება მოთხოვნისას (მონაცემები API-დან)
  { path: 'request/:id', renderMode: RenderMode.Server },
  { path: 'trip/:id', renderMode: RenderMode.Server },

  // საჯარო სტატიკური გვერდები: build-ისას მზადდება HTML
  { path: '', renderMode: RenderMode.Prerender },
  { path: 'home', renderMode: RenderMode.Prerender },
  { path: 'howtowork', renderMode: RenderMode.Prerender },
  { path: 'rules', renderMode: RenderMode.Prerender },
  { path: 'support', renderMode: RenderMode.Prerender },

  // SEO landing გვერდები (seo-pages.data.ts-დან)
  ...landingServerRoutes,

  // ავტორიზაცია, პროფილები, ფორმები, ადმინი: მხოლოდ ბრაუზერში
  { path: 'register', renderMode: RenderMode.Client },
  { path: 'forgot-password', renderMode: RenderMode.Client },
  { path: 'login', renderMode: RenderMode.Client },
  { path: 'senderProfile', renderMode: RenderMode.Client },
  { path: 'driverProfile', renderMode: RenderMode.Client },
  { path: 'senderProfile-android', renderMode: RenderMode.Client },
  { path: 'driverProfile-android', renderMode: RenderMode.Client },
  { path: 'profile', renderMode: RenderMode.Client },
  { path: 'send', renderMode: RenderMode.Client },
  { path: 'pickup', renderMode: RenderMode.Client },
  { path: 'listing', renderMode: RenderMode.Client },
  { path: 'navbar', renderMode: RenderMode.Client },
  { path: 'footer', renderMode: RenderMode.Client },
  { path: 'admin', renderMode: RenderMode.Client },
  { path: 'admin/**', renderMode: RenderMode.Client },

  // დანარჩენი ('**' → home redirect)
  { path: '**', renderMode: RenderMode.Server },
];