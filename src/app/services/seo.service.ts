import { Injectable, inject } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { Meta, Title } from '@angular/platform-browser';
import { DEFAULT_OG_IMAGE, SITE_NAME, SITE_URL } from '../seo/seo.config';

export interface SeoData {
  title: string;
  description: string;
  image?: string; // აბსოლუტური URL ან '/assets/...'
  url?: string; // აბსოლუტური URL ან '/path'
  type?: string;
  noindex?: boolean;
}

const JSON_LD_ID = 'json-ld';
const BREADCRUMB_ID = 'json-ld-breadcrumb';

@Injectable({ providedIn: 'root' })
export class SeoService {
  private titleService = inject(Title);
  private meta = inject(Meta);
  private document = inject(DOCUMENT);

  /**
   * გამოიძახე ყველა გვერდზე (პირადზეც, noindex: true-ით), რომ წინა გვერდის
   * meta/canonical/JSON-LD არ დარჩეს ახალ გვერდზე.
   */
  update(data: SeoData): void {
    const { title, description, image, type = 'website', noindex = false } = data;
    const finalImage = this.absolute(image) ?? DEFAULT_OG_IMAGE;
    const finalUrl = this.absolute(data.url);

    // წინა გვერდის სტრუქტურირებული მონაცემები არ უნდა დარჩეს
    this.removeById(JSON_LD_ID);
    this.removeById(BREADCRUMB_ID);

    this.titleService.setTitle(title);
    this.meta.updateTag({ name: 'description', content: description });

    this.meta.updateTag({
      name: 'robots',
      content: noindex ? 'noindex, nofollow' : 'index, follow, max-image-preview:large',
    });

    // Open Graph
    this.meta.updateTag({ property: 'og:title', content: title });
    this.meta.updateTag({ property: 'og:description', content: description });
    this.meta.updateTag({ property: 'og:type', content: type });
    this.meta.updateTag({ property: 'og:locale', content: 'ka_GE' });
    this.meta.updateTag({ property: 'og:site_name', content: SITE_NAME });
    this.meta.updateTag({ property: 'og:image', content: finalImage });

    // Twitter
    this.meta.updateTag({ name: 'twitter:card', content: 'summary_large_image' });
    this.meta.updateTag({ name: 'twitter:title', content: title });
    this.meta.updateTag({ name: 'twitter:description', content: description });
    this.meta.updateTag({ name: 'twitter:image', content: finalImage });

    // og:url და canonical: თუ url არ არის, წინა გვერდისა არ უნდა დარჩეს
    if (finalUrl) {
      this.meta.updateTag({ property: 'og:url', content: finalUrl });
      this.updateCanonical(finalUrl);
    } else {
      this.meta.removeTag("property='og:url'");
      this.removeCanonical();
    }
  }

  setJsonLd(data: object | object[]): void {
    this.writeJsonLd(JSON_LD_ID, data);
  }

  /** ბრეადქრამბის JSON-LD */
  setBreadcrumb(items: { name: string; url: string }[]): void {
    this.writeJsonLd(BREADCRUMB_ID, {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: items.map((item, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        name: item.name,
        item: this.absolute(item.url),
      })),
    });
  }

  // ---------- private ----------

  private absolute(value?: string): string | undefined {
    if (!value) return undefined;
    if (/^https?:\/\//i.test(value)) return value;
    return value.startsWith('/') ? SITE_URL + value : `${SITE_URL}/${value}`;
  }

  private updateCanonical(url: string): void {
    let link = this.document.querySelector<HTMLLinkElement>("link[rel='canonical']");
    if (!link) {
      link = this.document.createElement('link');
      link.setAttribute('rel', 'canonical');
      this.document.head.appendChild(link);
    }
    link.setAttribute('href', url);
  }

  private removeCanonical(): void {
    this.document.querySelector("link[rel='canonical']")?.remove();
  }

  private removeById(id: string): void {
    this.document.getElementById(id)?.remove();
  }

  private writeJsonLd(id: string, data: object | object[]): void {
    this.removeById(id);
    const script = this.document.createElement('script');
    script.id = id;
    script.type = 'application/ld+json';
    script.text = JSON.stringify(data);
    this.document.head.appendChild(script);
  }
}