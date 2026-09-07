export const OTP_EMAIL_TEMPLATE = `
  <div style="font-family: Arial, sans-serif; max-width: 600px; margin: auto; padding: 20px; background-color: #f9f9f9; border-radius: 10px;">
    <h2 style="color: #333;">Verify Your Email</h2>
    <p>Hello,</p>
    <p>Your one-time password (OTP) for email verification is:</p>
    <div style="font-size: 24px; font-weight: bold; color: #007BFF; text-align: center; margin: 20px 0;">
      {{otp}}
    </div>
    <p>This code is valid for 5 minutes. Please enter it in the verification field to proceed.</p>
    <p>If you did not request this, please ignore this email.</p>
    <hr style="margin: 30px 0; border: none; border-top: 1px solid #ddd;">
    <p style="font-size: 12px; color: #888;">© 2025 Your Company. All rights reserved.</p>
  </div>
`;
