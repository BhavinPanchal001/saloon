import { Link } from "react-router-dom";

export function RegisterPage() {
  return (
    <main className="grid min-h-screen place-items-center p-6">
      <section className="glass-card max-w-md space-y-4">
        <h1 className="text-xl font-semibold text-navy-900">Request an account</h1>
        <p>Ask your salon administrator to create your account and assign your role and outlet.</p>
        <Link className="btn-premium-primary" to="/login">Back to sign in</Link>
      </section>
    </main>
  );
}
