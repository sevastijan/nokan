'use client';

import { useState, useEffect } from 'react';
import { usePWASplash } from '../context/PWASplashContext';
import { useTranslation } from 'react-i18next';

/** Most screens are ready sooner; a loader for a blink only makes the change jump. */
const DELAY_MS = 500;

interface LoaderProps {
     text?: string;
}

/** Pulsing signet over the page area. The menu stays visible and usable. */
const Loader = ({ text }: LoaderProps) => {
     const { t } = useTranslation();
     const displayText = text ?? t('common.loading');
     const { isSplashActive } = usePWASplash();
     const [visible, setVisible] = useState(false);

     useEffect(() => {
          const timer = setTimeout(() => setVisible(true), DELAY_MS);
          return () => clearTimeout(timer);
     }, []);

     if (isSplashActive || !visible) return null;

     return (
          <div className="pointer-events-none fixed inset-0 z-20 flex items-center justify-center select-none md:left-sidebar animate-[fadeIn_0.3s_ease-out]">
               <img
                    src="/logo.svg"
                    alt="Nokan"
                    className="w-12 h-12 animate-pulse"
                    style={{ animationDuration: '2s' }}
               />

               <style>{`
                    @keyframes fadeIn {
                         from { opacity: 0; }
                         to { opacity: 1; }
                    }
               `}</style>
          </div>
     );
};

export default Loader;
