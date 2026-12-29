'use client';

import { useEffect, useState } from 'react';

import { useSearchParams } from 'next/navigation';

import { AlertCircle, Info, Loader2, Mail } from 'lucide-react';
import { signIn } from 'next-auth/react';

import { Alert, AlertDescription } from '@kit/ui/alert';
import { Button } from '@kit/ui/button';
import { Input } from '@kit/ui/input';
import { Label } from '@kit/ui/label';
import { Trans } from '@kit/ui/trans';

export function SignInForm({ returnTo }: { returnTo?: string } = {}) {
  const searchParams = useSearchParams();
  const callbackUrl = returnTo || searchParams.get('callbackUrl') || '/home';

  const [email, setEmail] = useState('');
  const [isLoading, setIsLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [emailSent, setEmailSent] = useState(false);
  const [emailAvailable, setEmailAvailable] = useState<boolean | null>(null);

  // Check if email provider is available on mount
  useEffect(() => {
    fetch('/api/auth/provider-availability')
      .then((res) => res.json())
      .then((data) => setEmailAvailable(data.emailAvailable))
      .catch(() => setEmailAvailable(false));
  }, []);

  const handleOAuthSignIn = async (provider: string) => {
    setIsLoading(provider);
    setError(null);

    try {
      await signIn(provider, {
        callbackUrl,
      });
    } catch {
      setError('An error occurred. Please try again.');
      setIsLoading(null);
    }
  };

  const handleMagicLinkSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading('email');
    setError(null);

    try {
      const result = await signIn('mailgun', {
        email,
        callbackUrl,
        redirect: false,
      });

      if (result?.error) {
        // Check for common error types
        if (
          result.error === 'Configuration' ||
          result.error === 'OAuthAccountNotLinked'
        ) {
          setError(
            'Magic link is not available. Please use Google or Microsoft sign-in.',
          );
        } else if (result.url && result.url.includes('/auth/sign-in')) {
          // NextAuth redirected back to sign-in, meaning the provider wasn't found
          setError(
            'Magic link is not available in development mode. Please use Google or Microsoft sign-in.',
          );
        } else {
          setError('Failed to send magic link. Please try again.');
        }
      } else if (result?.url && !result.url.includes('/auth/verify')) {
        // If we got a URL that's not the verify page, something went wrong
        setError(
          'Magic link is not available. Please use Google or Microsoft sign-in.',
        );
      } else {
        setEmailSent(true);
      }
    } catch {
      setError('An error occurred. Please try again.');
    } finally {
      setIsLoading(null);
    }
  };

  if (emailSent) {
    return (
      <div className="flex flex-col items-center space-y-4 text-center">
        <div className="rounded-full bg-green-100 p-3 dark:bg-green-900">
          <Mail className="h-6 w-6 text-green-600 dark:text-green-400" />
        </div>
        <h3 className="font-semibold">
          <Trans i18nKey={'auth:sendLinkSuccess'} />
        </h3>
        <p className="text-muted-foreground text-sm">
          {returnTo ? (
            <>
              Open the email sent to{' '}
              <strong className="break-all">{email}</strong> and click the
              sign-in button to return here. Check spam if it hasn’t arrived.
            </>
          ) : (
            <Trans i18nKey={'auth:sendLinkSuccessDescription'} />
          )}
        </p>
        <Button
          variant="outline"
          onClick={() => setEmailSent(false)}
          className="mt-4"
        >
          <Trans i18nKey={'auth:getNewLink'} />
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col space-y-6">
      {error && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {/* OAuth Providers */}
      <div className="flex flex-col space-y-3">
        <Button
          variant="outline"
          onClick={() => handleOAuthSignIn('google')}
          disabled={isLoading !== null}
          className="w-full"
        >
          {isLoading === 'google' ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <svg className="mr-2 h-4 w-4" viewBox="0 0 24 24">
              <path
                fill="currentColor"
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
              />
              <path
                fill="currentColor"
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
              />
              <path
                fill="currentColor"
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
              />
              <path
                fill="currentColor"
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
              />
            </svg>
          )}
          <Trans
            i18nKey={'auth:signInWithProvider'}
            values={{ provider: 'Google' }}
          />
        </Button>

        <Button
          variant="outline"
          onClick={() => handleOAuthSignIn('microsoft-entra-id')}
          disabled={isLoading !== null}
          className="w-full"
        >
          {isLoading === 'microsoft-entra-id' ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <svg className="mr-2 h-4 w-4" viewBox="0 0 24 24">
              <path fill="#f25022" d="M1 1h10v10H1z" />
              <path fill="#00a4ef" d="M1 13h10v10H1z" />
              <path fill="#7fba00" d="M13 1h10v10H13z" />
              <path fill="#ffb900" d="M13 13h10v10H13z" />
            </svg>
          )}
          <Trans
            i18nKey={'auth:signInWithProvider'}
            values={{ provider: 'Microsoft' }}
          />
        </Button>
      </div>

      {emailAvailable !== false && (
        <div className="relative">
          <div className="absolute inset-0 flex items-center">
            <span className="w-full border-t" />
          </div>
          <div className="relative flex justify-center text-xs uppercase">
            <span className="bg-background text-muted-foreground px-2">or</span>
          </div>
        </div>
      )}

      {/* Magic Link */}
      {emailAvailable === false ? (
        returnTo ? null : (
          <div className="rounded-lg border border-blue-200 bg-blue-50 p-4 dark:border-blue-800 dark:bg-blue-950">
            <div className="flex gap-3">
              <Info className="mt-0.5 h-5 w-5 flex-shrink-0 text-blue-600 dark:text-blue-400" />
              <div className="text-sm text-blue-800 dark:text-blue-200">
                <p className="font-medium">Magic link not available</p>
                <p className="mt-1 text-blue-700 dark:text-blue-300">
                  Email sign-in requires the production environment. Please use
                  Google or Microsoft to sign in during development.
                </p>
              </div>
            </div>
          </div>
        )
      ) : (
        <form onSubmit={handleMagicLinkSignIn} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="email">
              <Trans i18nKey={'account:emailLabel'} />
            </Label>
            <Input
              id="email"
              type="email"
              autoComplete="email"
              placeholder="you@company.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              disabled={isLoading !== null || emailAvailable === null}
            />
          </div>

          <Button
            type="submit"
            className="w-full"
            disabled={isLoading !== null || !email || emailAvailable === null}
          >
            {isLoading === 'email' || emailAvailable === null ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Mail className="mr-2 h-4 w-4" />
            )}
            <Trans i18nKey={'auth:sendEmailLink'} />
          </Button>
        </form>
      )}
    </div>
  );
}
