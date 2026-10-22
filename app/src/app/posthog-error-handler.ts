import { ErrorHandler, Injectable, Provider, inject } from '@angular/core';
import { PosthogService } from './partage/posthog.service';

@Injectable({ providedIn: 'root' })
class PostHogErrorHandler implements ErrorHandler {
  private readonly posthog = inject(PosthogService);

  handleError(error: unknown): void {
    console.error(error);
    this.posthog.captureException(extraireErreur(error));
  }
}

function extraireErreur(candidat: unknown): Error {
  const erreur =
    candidat && typeof candidat === 'object' && 'ngOriginalError' in candidat
      ? (candidat as { ngOriginalError: unknown }).ngOriginalError
      : candidat;

  if (erreur instanceof Error) {
    return erreur;
  }

  if (typeof erreur === 'string') {
    return new Error(erreur);
  }

  if (erreur && typeof erreur === 'object' && 'message' in erreur) {
    return new Error(String(erreur.message));
  }

  return new Error('Unknown error');
}

export function providePostHogErrorHandler(): Provider {
  return {
    provide: ErrorHandler,
    useExisting: PostHogErrorHandler,
  };
}
