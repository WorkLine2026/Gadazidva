import { Routes } from '@angular/router';
import { LANDING_PAGES } from './seo-pages.data';

export const landingRoutes: Routes = LANDING_PAGES.map((p) => ({
  path: p.slug,
  loadComponent: () =>
    import('./landing-page.component').then((m) => m.LandingPageComponent),
  data: { slug: p.slug },
}));