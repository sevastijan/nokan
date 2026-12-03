import type { Metadata } from 'next';
import ComponentGallery from './ComponentGallery';

export const metadata: Metadata = {
     title: 'Design system · Nokan',
     robots: { index: false, follow: false },
};

/**
 * Living gallery of the Nokan design-system components, used to check every state in both themes.
 */
export default function DesignSystemPage() {
     return <ComponentGallery />;
}
