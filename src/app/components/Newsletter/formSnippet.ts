/**
 * HTML of a subscribe form for a product site, shown in the list settings.
 *
 * @module app/components/Newsletter/formSnippet
 */

import type { NewsletterList } from '@/app/types/newsletterTypes';

/**
 * @param value - Attribute value.
 * @returns Escaped for an HTML attribute.
 */
function attr(value: string): string {
     return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

/**
 * @param list - List.
 * @param appUrl - Nokan address; defaults to the current page's origin.
 * @returns Form HTML posting to the subscribe endpoint.
 */
export function formSnippet(list: Pick<NewsletterList, 'name' | 'public_key'>, appUrl = typeof window === 'undefined' ? '' : window.location.origin): string {
     const consent = `Chcę dostawać newsletter ${list.name}. Mogę się wypisać w każdej chwili.`;
     return [
          `<form action="${attr(appUrl)}/api/newsletter/subscribe" method="post">`,
          `  <input type="hidden" name="key" value="${attr(list.public_key)}">`,
          `  <input type="hidden" name="consent" value="${attr(consent)}">`,
          '  <input type="email" name="email" required placeholder="Twój e-mail">',
          '  <input type="text" name="website" tabindex="-1" autocomplete="off" hidden>',
          '  <button type="submit">Zapisz się</button>',
          `  <small>${consent.replace(/</g, '&lt;')}</small>`,
          '</form>',
     ].join('\n');
}
