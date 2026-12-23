import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { ArrowRight, Eye, EyeOff, LoaderCircle, LockKeyhole } from "lucide-react";
import { useAuthStore } from "../../stores/authStore";
import "./login.css";

export function LoginPage() {
  const navigate = useNavigate();
  const login = useAuthStore((state) => state.login);
  const isLoading = useAuthStore((state) => state.isLoading);
  const loginError = useAuthStore((state) => state.loginError);
  const clearLoginError = useAuthStore((state) => state.clearLoginError);

  const [form, setForm] = useState({
    email: "",
    password: "",
  });
  const [showPassword, setShowPassword] = useState(false);

  const handleChange = (event) => {
    const { name, value } = event.target;
    clearLoginError();
    setForm((current) => ({ ...current, [name]: value }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    try {
      const result = await login(form);
      if (result.requires2FA) {
        navigate("/verify-otp", { state: { email: result.email, twoFaMethod: result.twoFaMethod } });
      } else {
        navigate(result.redirectTo);
      }
    } catch (error) {
      return error;
    }
  };

  return (
    <main className="salon-login">
      <div className="salon-login__card">
        <aside className="salon-login__story" aria-labelledby="salon-story-title">
          <img className="salon-login__brand" src="/GLOWY LOGO (Without BG).png" alt="Glowy — Glow to go with Glowy" width="164" height="49" />
          <div className="salon-login__portrait" aria-hidden="true">
            <div className="salon-login__photo" />
          </div>
          <div className="salon-login__story-content">
            <span className="salon-login__ornament" aria-hidden="true">✧</span>
            <h2 id="salon-story-title">The art of beauty.<br /><em>The ease of Glowy.</em></h2>
            <p>A little more care. A little more calm.<br />A beautiful way to run your salon.</p>
          </div>
          <p className="salon-login__story-footer"><span /> MADE FOR THE WAY YOU GLOW <span /></p>
        </aside>

        <section className="salon-login__panel" aria-labelledby="salon-login-title">
          <div className="salon-login__form-wrap">
            <p className="salon-login__eyebrow"><span /> YOUR EVERYDAY, ELEVATED</p>
            <h1 id="salon-login-title">Welcome back</h1>
            <p className="salon-login__intro">Settle in. Your salon is in good hands.</p>

            <form className="salon-login__form" onSubmit={handleSubmit} aria-busy={isLoading}>
              <div className="salon-login__field">
                <label htmlFor="email">Email address</label>
                <div className="salon-login__input-wrap">
                  <input id="email" name="email" type="email" placeholder="you@yoursalon.com" autoComplete="username" autoCapitalize="none" spellCheck={false} required value={form.email} onChange={handleChange} aria-describedby={loginError ? "salon-login-error" : undefined} />
                </div>
              </div>

              <div className="salon-login__field">
                <div className="salon-login__label-row">
                  <label htmlFor="password">Password</label>
                  <Link to="/forgot-password">Forgot password?</Link>
                </div>
                <div className="salon-login__input-wrap">
                  <input id="password" name="password" type={showPassword ? "text" : "password"} placeholder="Enter your password" autoComplete="current-password" required value={form.password} onChange={handleChange} aria-describedby={loginError ? "salon-login-error" : undefined} />
                  <button type="button" className="salon-login__password-toggle" onClick={() => setShowPassword((current) => !current)} aria-label={showPassword ? "Hide password" : "Show password"} aria-pressed={showPassword}>
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>

              {loginError && <p id="salon-login-error" className="salon-login__error" role="alert">{loginError}</p>}

              <button type="submit" className="salon-login__submit" disabled={isLoading}>
                {isLoading ? <><LoaderCircle size={18} className="salon-login__spinner" aria-hidden="true" /> Signing in…</> : <>Sign in <ArrowRight size={18} aria-hidden="true" /></>}
              </button>
            </form>

            <p className="salon-login__register">New to Glowy? <Link to="/register">Request an account</Link></p>
            <p className="salon-login__security"><LockKeyhole size={12} strokeWidth={1.5} aria-hidden="true" /> A private space for you and your salon.</p>
          </div>
        </section>
      </div>
      <footer className="salon-login__footer"><span>© {new Date().getFullYear()} Glowy</span><span>Thoughtfully made for the beauty business.</span></footer>
    </main>
  );
}
