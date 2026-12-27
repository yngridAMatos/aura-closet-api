import type { Stack } from 'aws-cdk-lib';
import * as iam from 'aws-cdk-lib/aws-iam';

/**
 * Permissão mínima para chamar SOMENTE os modelos configurados (nada de bedrock:*).
 * Cobre modelos "on-demand" e também perfis de inferência entre regiões (ids com prefixo us./eu./global.).
 * Obs.: a Converse API também usa a ação bedrock:InvokeModel.
 */
export function bedrockInvokePolicy(stack: Stack, modelIds: string[]): iam.PolicyStatement {
  const resources = modelIds.flatMap((id) => {
    const base = id.replace(/^(us|eu|apac|global)\./, '');
    return [
      `arn:${stack.partition}:bedrock:*::foundation-model/${base}`,
      `arn:${stack.partition}:bedrock:${stack.region}:${stack.account}:inference-profile/${id}`,
    ];
  });
  return new iam.PolicyStatement({ actions: ['bedrock:InvokeModel'], resources });
}
