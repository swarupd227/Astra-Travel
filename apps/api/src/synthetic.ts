import { forbidden } from '@astra/platform';
import type { ApiConfig } from './config';

/**
 * Synthetic content stands in for filed content that has not been supplied (ADR 0029). Only an environment
 * that says it holds sample data takes it in or sells from it.
 */
export function assertSyntheticAllowed(config: ApiConfig, synthetic: boolean): void {
  if (synthetic && !config.ALLOW_SYNTHETIC_CONTENT)
    throw forbidden(
      'Synthetic content cannot be loaded here: this environment takes only filed and supplied content.',
    );
}

/** Where synthetic content is not sold, a quote that rests on it says so and cannot be bound. */
export function withSyntheticGate<
  T extends {
    body: { bindable: boolean; notBindable: string[]; syntheticInputs?: string[] | undefined };
  },
>(config: ApiConfig, built: T): T {
  const refusal = syntheticRefusal(config, built.body.syntheticInputs ?? []);
  if (refusal) {
    built.body.bindable = false;
    built.body.notBindable.push(refusal);
  }
  return built;
}

/** Why a price built on synthetic content cannot be sold here, or nothing where it can. */
export const syntheticRefusal = (config: ApiConfig, inputs: string[]): string | null =>
  inputs.length && !config.ALLOW_SYNTHETIC_CONTENT
    ? `The price rests on synthetic content (${inputs.join(', ')}), which is never sold in this environment.`
    : null;
