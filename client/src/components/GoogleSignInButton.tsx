import React, { useEffect, useRef } from 'react';
import { Loader2 } from 'lucide-react';

interface GoogleCredentialResponse {
  credential: string;
}

interface GoogleButtonOptions {
  theme: 'outline';
  size: 'large';
  text: 'continue_with';
  shape: 'rectangular';
  width: number;
  locale: 'he';
}

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (options: {
            client_id: string;
            callback: (response: GoogleCredentialResponse) => void;
          }) => void;
          renderButton: (element: HTMLElement, options: GoogleButtonOptions) => void;
        };
      };
    };
  }
}

export const GOOGLE_CLIENT_ID = (import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '').trim();

let scriptLoadPromise: Promise<void> | undefined;

function loadGoogleIdentityServices(): Promise<void> {
  if (window.google?.accounts.id) return Promise.resolve();

  if (!scriptLoadPromise) {
    scriptLoadPromise = new Promise<void>((resolve, reject) => {
      const existingScript = document.querySelector<HTMLScriptElement>(
        'script[data-google-identity-services]',
      );
      const script = existingScript ?? document.createElement('script');
      const onLoad = () => {
        if (window.google?.accounts.id) resolve();
        else reject(new Error('Google Identity Services did not initialize'));
      };
      const onError = () => reject(new Error('Google Identity Services failed to load'));

      script.addEventListener('load', onLoad, { once: true });
      script.addEventListener('error', onError, { once: true });
      if (!existingScript) {
        script.src = 'https://accounts.google.com/gsi/client?hl=he';
        script.async = true;
        script.defer = true;
        script.dataset.googleIdentityServices = 'true';
        document.head.appendChild(script);
      }
    }).catch((error: unknown) => {
      scriptLoadPromise = undefined;
      throw error;
    });
  }

  return scriptLoadPromise;
}

interface GoogleSignInButtonProps {
  isLoading: boolean;
  onCredential: (credential: string) => void;
  onError: () => void;
}

export const GoogleSignInButton: React.FC<GoogleSignInButtonProps> = ({
  isLoading,
  onCredential,
  onError,
}) => {
  const buttonRef = useRef<HTMLDivElement>(null);
  const onCredentialRef = useRef(onCredential);
  const onErrorRef = useRef(onError);
  onCredentialRef.current = onCredential;
  onErrorRef.current = onError;

  useEffect(() => {
    if (!GOOGLE_CLIENT_ID || !buttonRef.current) return;
    let active = true;

    loadGoogleIdentityServices()
      .then(() => {
        if (!active || !buttonRef.current || !window.google) return;
        window.google.accounts.id.initialize({
          client_id: GOOGLE_CLIENT_ID,
          callback: ({ credential }) => onCredentialRef.current(credential),
        });
        window.google.accounts.id.renderButton(buttonRef.current, {
          theme: 'outline',
          size: 'large',
          text: 'continue_with',
          shape: 'rectangular',
          width: Math.min(320, buttonRef.current.clientWidth || 320),
          locale: 'he',
        });
      })
      .catch(() => {
        if (active) onErrorRef.current();
      });

    return () => {
      active = false;
    };
  }, []);

  if (!GOOGLE_CLIENT_ID) return null;

  return (
    <div className="mt-5 space-y-4">
      <div className="flex items-center gap-3 text-xs text-slate-500" aria-hidden="true">
        <span className="h-px flex-1 bg-slate-800" />
        <span>או</span>
        <span className="h-px flex-1 bg-slate-800" />
      </div>
      {isLoading && (
        <div className="flex items-center justify-center gap-2 text-sm text-slate-300" role="status">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>מתבצעת התחברות עם Google...</span>
        </div>
      )}
      <div
        ref={buttonRef}
        className={`flex justify-center${isLoading ? ' hidden' : ''}`}
        aria-hidden={isLoading}
      />
    </div>
  );
};
