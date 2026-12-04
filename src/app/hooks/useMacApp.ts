'use client';

import { useEffect, useState } from 'react';
import { isInsideMacApp, isMacPlatform } from '@/lib/mac-app';

/** Platform facts about the native macOS client, known after mount. */
export interface MacAppState {
     /** The browser runs on a Mac. */
     isMac: boolean;
     /** The page runs inside Nokan.app. */
     insideApp: boolean;
}

/**
 * Reads whether the browser is a Mac and whether the page runs inside the macOS app.
 * Both are `false` on the server and in the first render, so hydration matches.
 *
 * @returns The platform facts.
 */
export function useMacApp(): MacAppState {
     const [state, setState] = useState<MacAppState>({ isMac: false, insideApp: false });

     useEffect(() => {
          setState({ isMac: isMacPlatform(navigator), insideApp: isInsideMacApp(window) });
     }, []);

     return state;
}
