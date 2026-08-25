import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import type { EmailMessage } from '../../core/application/ports/email-queue';
import type { EmailSender } from '../../core/application/ports/email-sender';
import { maskEmail } from '../../common/utils/mask-email';

@Injectable()
export class SmtpEmailSender implements EmailSender {
  private readonly logger = new Logger(SmtpEmailSender.name);
  private readonly transporter;

  constructor(private readonly config: ConfigService) {
    this.transporter = nodemailer.createTransport({
      host: this.config.get<string>('email.smtp.host'),
      port: this.config.get<number>('email.smtp.port', 587),
      secure: this.config.get<boolean>('email.smtp.secure', false),
      auth: {
        user: this.config.get<string>('email.smtp.user', ''),
        pass: this.config.get<string>('email.smtp.pass', ''),
      },
    });
  }

  async send(message: EmailMessage): Promise<void> {
    const from = this.config.get<string>('email.from', 'noreply@saas.local');
    await this.transporter.sendMail({
      from,
      to: message.to,
      subject: message.subject,
      text: message.text,
    });
    this.logger.log({
      message: 'Email sent via SMTP',
      to: maskEmail(message.to),
      subject: message.subject,
    });
  }
}
