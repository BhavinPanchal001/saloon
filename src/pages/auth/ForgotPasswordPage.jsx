import { Link } from "react-router-dom";

export function ForgotPasswordPage() {
  return (
    <main className="grid min-h-screen place-items-center p-6">
      <section className="glass-card max-w-md space-y-4">
        <h1 className="text-xl font-semibold text-navy-900">Recover your account</h1>
        <p>Contact your salon administrator to verify your identity and request a password reset.</p>
        <Link className="btn-premium-primary" to="/login">Back to sign in</Link>
      </section>
    </main>
  );
}
