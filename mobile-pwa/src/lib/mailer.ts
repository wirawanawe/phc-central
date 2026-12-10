import nodemailer from "nodemailer";

export interface SendOtpResult {
  sentViaSmtp: boolean;
  devOtp?: string;
}

export async function sendOtpEmail(
  toEmail: string,
  fullName: string,
  otpCode: string
): Promise<SendOtpResult> {
  const host = process.env.SMTP_HOST?.trim();
  const port = Number(process.env.SMTP_PORT ?? "587");
  const user = process.env.SMTP_USER?.trim();
  const rawPass = process.env.SMTP_PASS?.trim();
  const pass = host?.toLowerCase().includes("gmail.com")
    ? rawPass?.replace(/\s+/g, "")
    : rawPass;
  const from = process.env.SMTP_FROM?.trim() || user || "no-reply@phc-care.local";
  const secure = (process.env.SMTP_SECURE ?? (port === 465 ? "true" : "false")).toLowerCase() === "true";

  // Jika SMTP belum dikonfigurasi, aktifkan fallback lokal agar pengujian tetap berjalan lancar
  if (!host || !user || !pass) {
    console.log(`[PHC Care OTP] Email: ${toEmail} | Kode OTP: ${otpCode} (berlaku 10 menit)`);
    return { sentViaSmtp: false, devOtp: otpCode };
  }

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure,
    auth: { user, pass },
  });

  await transporter.sendMail({
    from: `"PHC Care — PT Doctor PHC Indonesia" <${from}>`,
    to: toEmail,
    subject: `${otpCode} adalah kode verifikasi akun PHC Care Anda`,
    text: `Halo ${fullName},\n\nKode OTP verifikasi akun PHC Care Anda adalah: ${otpCode}\nKode berlaku selama 10 menit. Jangan bagikan kode ini kepada siapa pun.\n\nSalam,\nPT Doctor PHC Indonesia`,
    html: `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; color: #182224;">
        <p style="font-size: 14px; color: #0d6e6e; font-weight: 700; margin: 0 0 12px;">PHC Care — PT Doctor PHC Indonesia</p>
        <h2 style="font-size: 20px; margin: 0 0 8px;">Verifikasi Email Anda</h2>
        <p style="font-size: 14px; color: #526264; line-height: 1.5; margin: 0 0 20px;">
          Halo <strong>${fullName}</strong>, masukkan kode OTP berikut untuk menyelesaikan pendaftaran dan menghubungkan data Rekam Medis Elektronik (RME) Anda:
        </p>
        <div style="background: #eef7f6; border: 1px solid #c3e2de; border-radius: 12px; padding: 18px; text-align: center; margin-bottom: 20px;">
          <span style="font-family: monospace; font-size: 32px; font-weight: 700; letter-spacing: 8px; color: #0d6e6e;">${otpCode}</span>
        </div>
        <p style="font-size: 12px; color: #7a8a8c; margin: 0;">
          Kode berlaku selama 10 menit. Abaikan email ini jika Anda tidak merasa mendaftar di PHC Care.
        </p>
      </div>
    `,
  });

  return { sentViaSmtp: true };
}
