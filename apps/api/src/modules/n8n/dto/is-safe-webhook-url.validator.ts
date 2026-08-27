import {
  registerDecorator,
  ValidationArguments,
  ValidationOptions,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';
import { isSafeWebhookUrl } from '../../../core/application/utils/is-safe-webhook-url';

@ValidatorConstraint({ name: 'isSafeWebhookUrl', async: false })
export class IsSafeWebhookUrlConstraint
  implements ValidatorConstraintInterface
{
  validate(value: unknown): boolean {
    return typeof value === 'string' && isSafeWebhookUrl(value);
  }

  defaultMessage(_args: ValidationArguments): string {
    return 'webhookUrl must be a public https URL (http is only allowed outside production; loopback, link-local and private targets are forbidden)';
  }
}

export function IsSafeWebhookUrl(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string): void {
    registerDecorator({
      name: 'isSafeWebhookUrl',
      target: object.constructor,
      propertyName,
      options: validationOptions,
      validator: IsSafeWebhookUrlConstraint,
    });
  };
}