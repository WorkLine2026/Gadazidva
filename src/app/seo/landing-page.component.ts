import { Component, OnInit, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { SeoService } from '../services/seo.service';
import { LANDING_PAGES, LandingPage } from './seo-pages.data';
import { SITE_NAME, SITE_URL } from './seo.config';

@Component({
  selector: 'app-landing-page',
  imports: [RouterLink],
  template: `
    @if (page) {
      <main class="lp">
        <header class="lp-hero">
          <h1>{{ page.h1 }}</h1>
          <p class="lp-intro">{{ page.intro }}</p>
          <div class="lp-cta">
            <a class="lp-btn lp-btn-primary" routerLink="/send">ამანათის გაგზავნა</a>
            <a class="lp-btn lp-btn-secondary" routerLink="/pickup">მძღოლად გამოდი</a>
          </div>
        </header>

        @for (s of page.sections; track s.h2) {
          <section class="lp-section">
            <h2>{{ s.h2 }}</h2>
            <p>{{ s.text }}</p>
          </section>
        }

        <section class="lp-section">
          <h2>ხშირად დასმული კითხვები</h2>
          @for (f of page.faq; track f.q) {
            <details class="lp-faq">
              <summary>{{ f.q }}</summary>
              <p>{{ f.a }}</p>
            </details>
          }
        </section>

        <nav class="lp-section" aria-label="სხვა მიმართულებები და სერვისები">
          <h2>სხვა მიმართულებები და სერვისები</h2>
          <ul class="lp-links">
            @for (r of related; track r.slug) {
              <li><a [routerLink]="'/' + r.slug">{{ r.h1 }}</a></li>
            }
          </ul>
        </nav>
      </main>
    }
  `,
  styles: [
    `
      .lp { max-width: 860px; margin: 0 auto; padding: 96px 20px 48px; line-height: 1.7; }
      .lp-hero h1 { font-size: clamp(1.6rem, 4vw, 2.4rem); line-height: 1.25; margin: 0 0 16px; }
      .lp-intro { font-size: 1.1rem; margin: 0 0 24px; }
      .lp-cta { display: flex; flex-wrap: wrap; gap: 12px; margin-bottom: 32px; }
      .lp-btn { display: inline-block; padding: 12px 22px; border-radius: 10px; text-decoration: none; font-weight: 600; }
      .lp-btn-primary { background: #ff7a1a; color: #fff; }
      .lp-btn-secondary { border: 2px solid #0b2447; color: #0b2447; }
      .lp-section { margin-top: 32px; }
      .lp-section h2 { font-size: 1.35rem; margin: 0 0 8px; }
      .lp-faq { border-bottom: 1px solid #ddd; padding: 10px 0; }
      .lp-faq summary { cursor: pointer; font-weight: 600; }
      .lp-links { list-style: none; padding: 0; display: grid; gap: 8px; }
      .lp-links a { color: #0b2447; }
    `,
  ],
})
export class LandingPageComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private seo = inject(SeoService);

  page?: LandingPage;
  related: LandingPage[] = [];

  ngOnInit(): void {
    const slug = this.route.snapshot.data['slug'] as string;
    this.page = LANDING_PAGES.find((p) => p.slug === slug);
    if (!this.page) return;

    this.related = LANDING_PAGES.filter((p) => p.slug !== slug);
    const url = `${SITE_URL}/${slug}`;

    this.seo.update({
      title: `${this.page.title} | ${SITE_NAME}`,
      description: this.page.description,
      url,
    });

    this.seo.setJsonLd({
      '@context': 'https://schema.org',
      '@type': 'Service',
      name: this.page.h1,
      serviceType: 'ამანათის გაგზავნა',
      url,
      areaServed: { '@type': 'Country', name: 'საქართველო' },
      provider: { '@type': 'Organization', name: SITE_NAME, url: SITE_URL },
    });

    this.seo.setBreadcrumb([
      { name: 'მთავარი', url: SITE_URL + '/' },
      { name: this.page.h1, url },
    ]);
  }
}