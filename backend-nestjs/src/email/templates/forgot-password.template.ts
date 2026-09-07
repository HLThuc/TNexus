export const FORGOT_PASSWORD_EMAIL_TEMPLATE = `
  <div style="font-family: Arial, sans-serif; max-width: 600px; margin: auto; padding: 20px; background-color: #f9f9f9; border-radius: 10px;">
    <h2 style="color: #333;">Password Reset Request</h2>
    <p>Hello,</p>
    <p>You have requested a password reset for your account.</p>
    <p>Please click the button below to reset your password:</p>
    <div style="text-align: center; margin: 20px 0;">
      <a href="{{resetUrl}}"
          style="background-color: #007BFF; color: white; padding: 10px 20px; text-decoration: none; border-radius: 5px;">
        Reset Password
      </a>
    </div>
    <p>If you did not request this, please ignore this email.</p>
    <p>This link will expire in 5 minutes.</p>
    <hr style="margin: 30px 0; border: none; border-top: 1px solid #ddd;">
    <p style="font-size: 12px; color: #888;">© 2025 Your Company. All rights reserved.</p>
  </div>
`;
