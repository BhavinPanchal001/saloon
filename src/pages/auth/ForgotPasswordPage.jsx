import { Link } from "react-router-dom";

export function ForgotPasswordPage() {
  return (
    <div className="min-h-screen px-4 py-8 md:px-10">
      <div className="mx-auto grid min-h-[calc(100vh-4rem)] max-w-7xl overflow-hidden rounded-[2rem] border border-white/70 bg-white/50 shadow-float backdrop-blur-xl lg:grid-cols-[1.1fr_0.9fr]">
        <section className="relative overflow-hidden bg-slate-950 px-8 py-10 text-white md:px-12 md:py-14">
          <p className="text-xs font-semibold uppercase tracking-[0.4em] text-brand-200">GLOWy</p>
          <h1 className="mt-6 max-w-lg text-5xl leading-tight md:text-6xl">Recover access to your account.</h1>
        </section>
        <section className="flex items-center justify-center px-6 py-10 md:px-10">
          <div className="w-full max-w-md">
            <h2 className="text-4xl text-slate-900">Forgot your password?</h2>
            <p className="mt-4 text-sm leading-7 text-slate-600">Self-service password recovery is not available. Please contact your salon administrator to reset your password securely.</p>
            <Link to="/login" className="btn-primary mt-8 block w-full text-center">Back to sign in</Link>
          </div>
        </section>
      </div>
    </div>
  );
}
