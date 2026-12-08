import { join } from 'path';

export enum EmailTemplateTypeEnum {
  FORGOT_PASSWORD = 'FORGOT_PASSWORD',
  OTP = 'OTP',
  THRESHOLD_WARNING = 'THRESHOLD_WARNING',
}

export const EMAIL_TEMPLATE_PATH_MAP: Record<EmailTemplateTypeEnum, string> = {
  [EmailTemplateTypeEnum.FORGOT_PASSWORD]: join(__dirname, '../templates/forgot-password.template.html'),
  [EmailTemplateTypeEnum.OTP]: join(__dirname, '../templates/otp.template.html'),
  [EmailTemplateTypeEnum.THRESHOLD_WARNING]: join(__dirname, '../templates/threshold-warning.template.html'),
};

export type ForgotPasswordContext = {
  resetUrl: string;
};

export type OtpContext = {
  otp: string;
};

export type ThresholdWarningContext = {
  ruleName: string;
  content: string;
  timestamp: Date;
};

export type EmailBase = {
  to: string;
  subject: string;
};

export type EmailForgotPassword = EmailBase & {
  templateType: EmailTemplateTypeEnum.FORGOT_PASSWORD;
  templateContext: ForgotPasswordContext;
};

export type EmailOtp = EmailBase & {
  templateType: EmailTemplateTypeEnum.OTP;
  templateContext: OtpContext;
};

export type EmailThresholdWarning = EmailBase & {
  templateType: EmailTemplateTypeEnum.THRESHOLD_WARNING;
  templateContext: ThresholdWarningContext;
};

export type EmailQueue = EmailForgotPassword | EmailOtp | EmailThresholdWarning;
