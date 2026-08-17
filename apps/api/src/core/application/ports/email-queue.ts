export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
}

export interface EmailQueue {
  enqueue(message: EmailMessage): Promise<void>;
}

export const EMAIL_QUEUE = Symbol('EMAIL_QUEUE');
