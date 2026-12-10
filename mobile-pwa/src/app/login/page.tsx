"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
} from "lucide-react";

export default function PatientLoginPage() {
  const router = useRouter();
  const [step, setStep] = useState<"login" | "otp">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [devOtp, setDevOtp] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setInfoMsg(null);
    try {
      const res = await fetch("/api/patient/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const data = await res.json();

      if (res.status === 403 && data.requireOtp) {
        setStep("otp");
        setDevOtp(data.devOtp ?? null);
        setInfoMsg(data.message || "Masukkan kode OTP yang dikirim ke email Anda.");
        return;
      }

      if (!res.ok) {
        throw new Error(data.error || "Gagal masuk");
      }

      router.replace("/");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal masuk");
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
    <div className="min-h-screen flex flex-col justify-between bg-[#f5f6f4] px-6 pt-12 pb-8">
      <div className="space-y-7">
        {/* Brand Header */}
        <div className="flex items-center gap-3">
          <img src="/logoPHC.png" alt="Logo PHC" className="w-11 h-11 object-contain" />
          <div>
            <p className="text-base font-bold text-[#182224] leading-tight">PHC Care</p>
            <p className="text-xs text-[#69797b]">Layanan Pasien Digital</p>
          </div>
        </div>

        {step === "login" ? (
          <>
            <div className="space-y-1.5 pt-1">
              <h1 className="text-[25px] font-bold tracking-tight text-[#182224] leading-tight">
                Masuk ke akun Anda
              </h1>
              <p className="text-[13.5px] text-[#5f7072] leading-relaxed">
                Akses rekam medis, riwayat kunjungan poli, diagnosa dokter, dan resep obat Anda.
              </p>
            </div>

            <form
              onSubmit={handleLogin}
              className="bg-white rounded-2xl border border-[#e3e9e7] p-5 shadow-[0_2px_12px_rgba(16,42,44,0.04)] space-y-4"
            >
              <div>
                <label className="block text-xs font-semibold text-[#314143] mb-1.5">Email</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#899b9d] absolute left-3.5 top-3.5" />
                  <input
                    type="email"
                    required
                    autoFocus
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="nama@email.com"
                    className="w-full rounded-xl border border-[#d6dfdd] bg-[#fbfcfc] pl-10 pr-3.5 py-3 text-sm text-[#182224] placeholder:text-[#9aa9ab] focus:outline-none focus:border-[#0d6e6e] focus:bg-white transition"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#314143] mb-1.5">Password</label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#899b9d] absolute left-3.5 top-3.5" />
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Masukkan password"
                    className="w-full rounded-xl border border-[#d6dfdd] bg-[#fbfcfc] pl-10 pr-3.5 py-3 text-sm text-[#182224] placeholder:text-[#9aa9ab] focus:outline-none focus:border-[#0d6e6e] focus:bg-white transition"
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
                disabled={loading}
                className="w-full rounded-xl bg-[#0d6e6e] hover:bg-[#0a5758] active:scale-[0.99] text-white py-3.5 px-4 text-sm font-semibold inline-flex items-center justify-center gap-2 transition disabled:opacity-50"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Memverifikasi...</span>
                  </>
                ) : (
                  <>
                    <span>Masuk</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>

            <div className="text-center text-xs text-[#5f7072]">
              Belum punya akun PHC Care?{" "}
              <Link href="/register" className="font-bold text-[#0d6e6e] hover:underline">
                Daftar sekarang
              </Link>
            </div>
          </>
        ) : (
          <>
            <div className="space-y-1.5 pt-1">
              <h1 className="text-[24px] font-bold tracking-tight text-[#182224]">
                Verifikasi Email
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
              {infoMsg && (
                <div className="rounded-xl bg-[#eef7f6] border border-[#c3e2de] p-3 text-xs text-[#0a5758]">
                  {infoMsg}
                </div>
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
                  onClick={() => setStep("login")}
                  className="text-[#6d7d7f] hover:text-[#182224]"
                >
                  Kembali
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

        <div className="flex items-start gap-2.5 px-1 text-[11.5px] text-[#6d7d7f]">
          <ShieldCheck className="w-4 h-4 text-[#0d6e6e] shrink-0 mt-0.5" />
          <p>Data Rekam Medis Elektronik (RME) Anda terenkripsi dan terlindungi.</p>
        </div>
      </div>

      <footer className="pt-8 text-center text-[11px] text-[#839395]">
        © {year} Copyrights by PT Doctor PHC Indonesia
      </footer>
    </div>
  );
}
