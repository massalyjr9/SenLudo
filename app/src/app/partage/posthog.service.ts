import { Injectable } from '@angular/core';
import posthog from 'posthog-js';
import { environment } from '../../environments/environment';

type Proprietes = Record<string, string | number | boolean>;

@Injectable({ providedIn: 'root' })
export class PosthogService {
  private initialized = false;

  constructor() {
    this.init();
  }

  capture(evenement: string, proprietes: Proprietes = {}) {
    if (this.initialized) {
      posthog.capture(evenement, proprietes);
    }
  }

  register(proprietes: Proprietes) {
    if (this.initialized) {
      posthog.register(proprietes);
    }
  }

  captureException(erreur: Error) {
    if (this.initialized) {
      posthog.captureException(erreur);
    }
  }

  logInfo(message: string, attributs: Proprietes = {}) {
    if (this.initialized) {
      posthog.logger.info(message, attributs);
    }
  }

  logWarn(message: string, attributs: Proprietes = {}) {
    if (this.initialized) {
      posthog.logger.warn(message, attributs);
    }
  }

  private init() {
    const { cle, hote } = environment.posthog;

    if (!cle) {
      this.signalerConfigurationManquante('NG_APP_POSTHOG_PROJECT_TOKEN');
      return;
    }

    if (!hote) {
      this.signalerConfigurationManquante('NG_APP_POSTHOG_HOST');
      return;
    }

    posthog.init(cle, {
      api_host: hote,
      logs: {
        serviceName: 'ludo-senegal-web',
        environment: environment.production ? 'production' : 'development',
      },
    });
    this.initialized = true;
  }

  private signalerConfigurationManquante(variable: string) {
    if (!environment.production) {
      throw new Error(
        `${variable} variable required by PostHog is missing or un-configured, this causes events to be silently missed. This error stops appearing once ${variable} is configured`,
      );
    }
  }
}
