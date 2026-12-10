"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  CreditCard,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  Phone,
  UserRound,
} from "lucide-react";

export default function PatientRegisterPage() {
  const router = useRouter();
  const [step, setStep] = useState<"form" | "otp">("form");

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [otpCode, setOtpCode] = useState("");
  const [devOtp, setDevOtp] = useState<string | null>(null);
  const [rmeInfo, setRmeInfo] = useState<{ count: number; name: string | null } | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password !== confirmPassword) {
      setError("Konfirmasi password tidak cocok.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/patient/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          full_name: fullName.trim(),
          email: email.trim(),
          phone: phone.trim(),
          identifier: identifier.trim(),
          password,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail ? `${data.error}: ${data.detail}` : data.error || "Registrasi gagal");

      setRmeInfo({ count: Number(data.rmeLinkedCount ?? 0), name: data.rmePatientName ?? null });
      setDevOtp(data.devOtp ?? null);
      setInfoMsg(data.message);
      setStep("otp");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Registrasi gagal");
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/patient/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), otp_code: otpCode.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Kode OTP tidak valid");
      router.replace("/");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Verifikasi OTP gagal");
    } finally {
      setLoading(false);
    }
  };

  const handleResendOtp = async () => {
    setError(null);
    setInfoMsg(null);
    try {
      const res = await fetch("/api/patient/resend-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal mengirim ulang OTP");
      setDevOtp(data.devOtp ?? null);
      setInfoMsg(data.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal mengirim ulang OTP");
    }
  };

  const year = new Date().getFullYear();

  return (
    <div className="min-h-screen flex flex-col justify-between bg-[#f5f6f4] px-6 pt-8 pb-8">
      <div className="space-y-6">
        {/* Top Back + Brand */}
        <div className="flex items-center justify-between">
          <Link
            href="/login"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#4e5f61] hover:text-[#182224]"
          >
            <ArrowLeft className="w-4 h-4" />
            Kembali ke Login
          </Link>
          <img src="/logoPHC.png" alt="Logo PHC" className="w-9 h-9 object-contain" />
        </div>

        {step === "form" ? (
          <>
            <div className="space-y-1">
              <h1 className="text-[24px] font-bold tracking-tight text-[#182224]">
                Daftar Akun Pasien
              </h1>
              <p className="text-[13px] text-[#5f7072] leading-relaxed">
                Lengkapi data di bawah. No. Peserta / NIK akan otomatis disinkronkan dengan data RME klinik Anda.
              </p>
            </div>

            <form
              onSubmit={handleRegister}
              className="bg-white rounded-2xl border border-[#e3e9e7] p-5 shadow-[0_2px_12px_rgba(16,42,44,0.04)] space-y-3.5"
            >
              <div>
                <label className="block text-xs font-semibold text-[#314143] mb-1">
                  Nama Lengkap *
                </label>
                <div className="relative">
                  <UserRound className="w-4 h-4 text-[#899b9d] absolute left-3.5 top-3" />
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Sesuai KTP / kartu peserta"
                    className="w-full rounded-xl border border-[#d6dfdd] bg-[#fbfcfc] pl-10 pr-3.5 py-2.5 text-sm text-[#182224] focus:outline-none focus:border-[#0d6e6e] focus:bg-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#314143] mb-1">
                  Email Aktif (untuk OTP) *
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#899b9d] absolute left-3.5 top-3" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="nama@email.com"
                    className="w-full rounded-xl border border-[#d6dfdd] bg-[#fbfcfc] pl-10 pr-3.5 py-2.5 text-sm text-[#182224] focus:outline-none focus:border-[#0d6e6e] focus:bg-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#314143] mb-1">
                  No. HP / WhatsApp
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-[#899b9d] absolute left-3.5 top-3" />
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="08xxxxxxxxxx"
                    className="w-full rounded-xl border border-[#d6dfdd] bg-[#fbfcfc] pl-10 pr-3.5 py-2.5 text-sm text-[#182224] focus:outline-none focus:border-[#0d6e6e] focus:bg-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#314143] mb-1">
                  No. Peserta atau No. Identitas (NIK) *
                </label>
                <div className="relative">
                  <CreditCard className="w-4 h-4 text-[#899b9d] absolute left-3.5 top-3" />
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="No. Peserta klinik atau 16 digit NIK"
                    className="w-full rounded-xl border border-[#d6dfdd] bg-[#fbfcfc] pl-10 pr-3.5 py-2.5 text-sm font-mono text-[#182224] placeholder:font-sans focus:outline-none focus:border-[#0d6e6e] focus:bg-white"
                  />
                </div>
                <p className="text-[11px] text-[#7a8a8c] mt-1">
                  Otomatis menghubungkan akun Anda dengan riwayat RME di jaringan klinik PHC.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-3 pt-1">
                <div>
                  <label className="block text-xs font-semibold text-[#314143] mb-1">
                    Password *
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-[#899b9d] absolute left-3.5 top-3" />
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Minimal 6 karakter"
                      className="w-full rounded-xl border border-[#d6dfdd] bg-[#fbfcfc] pl-10 pr-3.5 py-2.5 text-sm text-[#182224] focus:outline-none focus:border-[#0d6e6e] focus:bg-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#314143] mb-1">
                    Konfirmasi Password *
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-[#899b9d] absolute left-3.5 top-3" />
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Ulangi password"
                      className="w-full rounded-xl border border-[#d6dfdd] bg-[#fbfcfc] pl-10 pr-3.5 py-2.5 text-sm text-[#182224] focus:outline-none focus:border-[#0d6e6e] focus:bg-white"
                    />
                  </div>
                </div>
              </div>

              {error && (
                <div className="rounded-xl bg-[#fef3f2] border border-[#fecdca] p-3 text-xs text-[#b42318] flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-xl bg-[#0d6e6e] hover:bg-[#0a5758] text-white py-3.5 px-4 text-sm font-semibold inline-flex items-center justify-center gap-2 transition disabled:opacity-50"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Menghubungkan RME &amp; Mengirim OTP...</span>
                  </>
                ) : (
                  <>
                    <span>Daftar &amp; Kirim OTP</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>
          </>
        ) : (
          <>
            <div className="space-y-1">
              <h1 className="text-[24px] font-bold tracking-tight text-[#182224]">
                Verifikasi Kode OTP
              </h1>
              <p className="text-[13px] text-[#5f7072]">
                Masukkan 6 digit kode OTP yang dikirim ke{" "}
                <strong className="text-[#182224]">{email}</strong>.
              </p>
            </div>

            <form
              onSubmit={handleVerifyOtp}
              className="bg-white rounded-2xl border border-[#e3e9e7] p-5 shadow-[0_2px_12px_rgba(16,42,44,0.04)] space-y-4"
            >
              {rmeInfo && rmeInfo.count > 0 && (
                <div className="rounded-xl bg-[#eef7f6] border border-[#c3e2de] p-3 text-xs text-[#0a5758] flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-[#0d6e6e]" />
                  <span>
                    Data RME ditemukan untuk <strong>{rmeInfo.name || fullName}</strong> di{" "}
                    <strong>{rmeInfo.count}</strong> klinik dan siap disinkronkan setelah verifikasi.
                  </span>
                </div>
              )}

              {infoMsg && (
                <p className="text-xs text-[#4f6062]">{infoMsg}</p>
              )}

              {devOtp && (
                <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900">
                  Mode lokal (SMTP belum diset): kode OTP Anda adalah{" "}
                  <strong className="font-mono text-sm tracking-widest">{devOtp}</strong>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-[#314143] mb-1.5">
                  Kode OTP (6 Digit)
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-[#899b9d] absolute left-3.5 top-3.5" />
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    autoFocus
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ""))}
                    placeholder="000000"
                    className="w-full rounded-xl border border-[#d6dfdd] bg-[#fbfcfc] pl-10 pr-3.5 py-3 text-center text-lg font-mono tracking-[0.4em] text-[#182224] focus:outline-none focus:border-[#0d6e6e] focus:bg-white"
                  />
                </div>
              </div>

              {error && (
                <div className="rounded-xl bg-[#fef3f2] border border-[#fecdca] p-3 text-xs text-[#b42318] flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={loading || otpCode.length !== 6}
                className="w-full rounded-xl bg-[#0d6e6e] hover:bg-[#0a5758] text-white py-3.5 px-4 text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>Verifikasi &amp; Masuk</span>
              </button>

              <div className="flex items-center justify-between text-xs pt-1">
                <button
                  type="button"
                  onClick={() => setStep("form")}
                  className="text-[#6d7d7f] hover:text-[#182224]"
                >
                  Ubah data
                </button>
                <button
                  type="button"
                  onClick={handleResendOtp}
                  className="font-semibold text-[#0d6e6e] hover:underline"
                >
                  Kirim ulang OTP
                </button>
              </div>
            </form>
          </>
        )}
      </div>

      <footer className="pt-8 text-center text-[11px] text-[#839395]">
        © {year} Copyrights by PT Doctor PHC Indonesia
      </footer>
    </div>
  );
}
