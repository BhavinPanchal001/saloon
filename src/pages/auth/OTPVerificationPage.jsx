import { useState, useRef } from "react";
import { useNavigate, Navigate, Link } from "react-router-dom";
import { useToastStore } from "../../stores/toastStore";
import { useAuthStore } from "../../stores/authStore";

export function OTPVerificationPage() {
  const navigate = useNavigate();
  const toast = useToastStore();
  const verifyOTP = useAuthStore((state) => state.verifyOTP);
  const email = useAuthStore((state) => state.pendingEmail);
  const challenge = useAuthStore((state) => state.pendingChallenge);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const [isLoading, setIsLoading] = useState(false);
  const [otpError, setOtpError] = useState(null);
  const [otp, setOtp] = useState(["", "", "", "", "", ""]);
  const inputRefs = useRef([]);
  const submitting = useRef(false);

  const handleChange = (index, value) => {
    // Only allow numbers
    if (!/^\d*$/.test(value)) return;

    const newOtp = [...otp];
    newOtp[index] = value.slice(-1); // Only keep last digit
    setOtp(newOtp);

    // Auto-focus next input
    if (value && index < 5) {
      inputRefs.current[index + 1]?.focus();
    }

  };

  const handleKeyDown = (index, event) => {
    // Handle backspace
    if (event.key === "Backspace") {
      if (!otp[index] && index > 0) {
        // If current input is empty, focus previous
        inputRefs.current[index - 1]?.focus();
      } else {
        // Clear current input
        const newOtp = [...otp];
        newOtp[index] = "";
        setOtp(newOtp);
      }
    }

    // Handle arrow keys
    if (event.key === "ArrowLeft" && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }
    if (event.key === "ArrowRight" && index < 5) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handlePaste = (event) => {
    event.preventDefault();
    const pastedData = event.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);

    if (pastedData) {
      const newOtp = [...otp];
      pastedData.split("").forEach((digit, index) => {
        if (index < 6) newOtp[index] = digit;
      });
      setOtp(newOtp);

      // Focus the appropriate input
      const focusIndex = Math.min(pastedData.length, 5);
      inputRefs.current[focusIndex]?.focus();

    }
  };

  const handleVerify = async (otpString = null) => {
    const codeToVerify = otpString || otp.join("");

    if (codeToVerify.length !== 6) {
      setOtpError("Please enter all 6 digits.");
      return;
    }

    if (submitting.current) return;
    submitting.current = true;
    setIsLoading(true);
    setOtpError(null);

    try {
      const result = await verifyOTP({ email, otp: codeToVerify });
      toast.success("Verification successful!");
      navigate(result.redirectTo);
    } catch (error) {
      if (!useAuthStore.getState().pendingChallenge) {
        toast.error(error.message || "Please sign in again.");
        navigate("/login", { replace: true });
      } else setOtpError(error.message || "Invalid verification code. Please try again.");
      setOtp(["", "", "", "", "", ""]);
      inputRefs.current[0]?.focus();
    } finally {
      submitting.current = false;
      setIsLoading(false);
    }
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    handleVerify();
  };

  if (!challenge && !isAuthenticated) return <Navigate to="/login" replace />;

  return (
    <div className="min-h-screen px-4 py-8 md:px-10">
      <div className="mx-auto grid min-h-[calc(100vh-4rem)] max-w-7xl overflow-hidden rounded-[2rem] border border-white/70 bg-white/50 shadow-float backdrop-blur-xl lg:grid-cols-[1.1fr_0.9fr]">
        {/* Left Panel - Hero Section */}
        <section className="relative overflow-hidden bg-slate-950 px-8 py-10 text-white md:px-12 md:py-14">
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(221,111,53,0.35),transparent_28%),radial-gradient(circle_at_bottom_right,rgba(255,255,255,0.12),transparent_26%)]" />
          <div className="relative z-10">
            <p className="text-xs font-semibold uppercase tracking-[0.4em] text-brand-200">
              GLOWy
            </p>
            <h1 className="mt-6 max-w-lg text-5xl leading-tight md:text-6xl">
              Secure your account.
            </h1>
            <p className="mt-6 max-w-xl text-base leading-8 text-slate-300">
              Two-factor authentication adds an extra layer of security to your salon
              management system. Verify your identity with a one-time code from
              your authenticator app.
            </p>

            <div className="mt-10 grid gap-4 md:grid-cols-3">
              {[
                ["Enhanced Security", "2FA prevents unauthorized access even if your password is compromised."],
                ["Easy Verification", "Use your authenticator app to generate your verification code."],
                ["Trusted Access", "Your password and authenticator code are required when two-factor authentication is enabled."],
              ].map(([title, description]) => (
                <div
                  key={title}
                  className="rounded-3xl border border-white/10 bg-white/5 p-5 backdrop-blur"
                >
                  <h2 className="text-xl text-white">{title}</h2>
                  <p className="mt-3 text-sm leading-7 text-slate-300">{description}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Right Panel - Form Section */}
        <section className="flex items-center justify-center px-6 py-10 md:px-10">
          <div className="w-full max-w-md">
            <p className="text-xs font-semibold uppercase tracking-[0.32em] text-brand-700">
              Two-Factor Authentication
            </p>
            <h2 className="mt-4 text-4xl text-slate-900">Verify your identity</h2>
            <p className="mt-4 text-sm leading-7 text-slate-600">
              Open your authenticator app and enter the <span className="font-semibold text-slate-900">6-digit code</span> for Glowy Saloon.
            </p>

            <form className="mt-8" onSubmit={handleSubmit}>
              {/* OTP Input Fields */}
              <div className="flex justify-center gap-3">
                {otp.map((digit, index) => (
                  <input
                    key={index}
                    ref={(el) => (inputRefs.current[index] = el)}
                    type="text"
                    inputMode="numeric"
                    aria-label={`Verification digit ${index + 1}`}
                    maxLength={1}
                    value={digit}
                    onChange={(e) => handleChange(index, e.target.value)}
                    onKeyDown={(e) => handleKeyDown(index, e)}
                    onPaste={index === 0 ? handlePaste : undefined}
                    disabled={isLoading}
                    className="h-14 w-12 rounded-2xl border-2 border-slate-200 bg-white text-center text-2xl font-bold text-slate-900 transition-all focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-500/20 disabled:opacity-50 sm:h-16 sm:w-14"
                  />
                ))}
              </div>

              {otpError ? (
                <div className="mt-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
                  {otpError}
                </div>
              ) : null}

              {/* Verify Button */}
              <button
                type="submit"
                className="btn-primary mt-8 w-full"
                disabled={isLoading || otp.join("").length !== 6}
              >
                {isLoading ? "Verifying..." : "Verify & Continue"}
              </button>

              {/* Alternative Options */}
              <div className="mt-6 text-center">
                <p className="text-sm text-slate-500">
                  Wrong email?{" "}
                  <Link
                    to="/login"
                    onClick={() => useAuthStore.setState({ pendingEmail: null, pendingChallenge: null })}
                    className="font-medium text-brand-700 transition-colors hover:text-brand-800"
                  >
                    Start over
                  </Link>
                </p>
              </div>
            </form>
          </div>
        </section>
      </div>
    </div>
  );
}
