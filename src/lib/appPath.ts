/**
 * @param link - Stored link of a notification.
 * @returns The link when it is a path inside the app (`/...`), otherwise null, so a stored link can never lead to another site.
 */
export function appPath(link: string | null | undefined): string | null {
     if (!link || !link.startsWith('/') || link.startsWith('//') || link.includes('\\')) return null;
     return link;
}
