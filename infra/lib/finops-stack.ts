import { Stack, type StackProps } from 'aws-cdk-lib';
import * as budgets from 'aws-cdk-lib/aws-budgets';
import type { Construct } from 'constructs';

export interface FinOpsStackProps extends StackProps {
  email: string;
  /** Limite mensal em dólares (padrão: 15, dentro do voucher de US$ 20). */
  limitUsd: number;
}

/**
 * AWS Budget mensal com alertas por e-mail em 50 %, 80 % e 100 % do gasto real e em 100 % da previsão.
 * Stack OPCIONAL (só é criada com -c budgetEmail=...), porque algumas contas de bootcamp não permitem criar budgets.
 */
export class FinOpsStack extends Stack {
  constructor(scope: Construct, id: string, props: FinOpsStackProps) {
    super(scope, id, props);

    const assinante = [{ subscriptionType: 'EMAIL', address: props.email }];
    const aviso = (tipo: 'ACTUAL' | 'FORECASTED', percentual: number) => ({
      notification: {
        notificationType: tipo,
        comparisonOperator: 'GREATER_THAN',
        threshold: percentual,
        thresholdType: 'PERCENTAGE',
      },
      subscribers: assinante,
    });

    new budgets.CfnBudget(this, 'MonthlyBudget', {
      budget: {
        budgetName: 'aura-closet-mensal',
        budgetType: 'COST',
        timeUnit: 'MONTHLY',
        budgetLimit: { amount: props.limitUsd, unit: 'USD' },
      },
      notificationsWithSubscribers: [aviso('ACTUAL', 50), aviso('ACTUAL', 80), aviso('ACTUAL', 100), aviso('FORECASTED', 100)],
    });
  }
}
