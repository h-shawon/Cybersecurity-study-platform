import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import LangSwitch from '../components/LangSwitch.jsx';

export default function Signup() {
  const { signup, user } = useAuth();
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (user) { navigate('/', { replace: true }); return null; }

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (username.trim().length < 3) { setError('username must be at least 3 characters'); return; }
    setBusy(true);
    try {
      await signup(email, username);
      navigate('/');
    } catch (err) {
      setError(err.message || 'signup failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-wrap">
      <header className="auth-top"><LangSwitch /></header>
      <div className="auth-card">
        <div className="brand">
          <img className="brand-logo" src="/brand-logo.png" alt="" />
          <span>CyberStudy<small>English · <span lang="bn">বাংলা</span></small></span>
        </div>
        <span className="category">HTB Academy</span>
        <h1>Create account</h1>
        <p className="sub">Track progress and streaks across every path.</p>
        <form onSubmit={submit}>
          <div className="field">
            <label>Email</label>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
          </div>
          <div className="field">
            <label>Username <span className="faint">(shown as your name, used to sign in)</span></label>
            <input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" maxLength={30} required />
          </div>
          {error && <div className="auth-error">{error}</div>}
          <button className="primary" disabled={busy}>
            {busy ? <span className="spin" /> : 'Register'}
          </button>
        </form>
        <div className="auth-switch">
          Already registered? <Link to="/login">Sign in</Link>
        </div>
      </div>
    </div>
  );
}
