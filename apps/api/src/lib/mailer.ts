import nodemailer from 'nodemailer';
import { env } from '../config/env';
import { logger } from './logger';

const transport = env.SMTP_URL ? nodemailer.createTransport(env.SMTP_URL) : null;

export async function sendMail(to: string, subject: string, text: string): Promise<void> {
  if (!transport) {
    logger.warn({ to, subject }, 'SMTP_URL not set; email not sent (dev only)');
    return;
  }
  await transport.sendMail({ from: env.EMAIL_FROM, to, subject, text });
}
