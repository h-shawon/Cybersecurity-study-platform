import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import LangSwitch from '../components/LangSwitch.jsx';

export default function Login() {
  const { login, user } = useAuth();
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (user) { navigate('/', { replace: true }); return null; }

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await login(username);
      navigate('/');
    } catch (err) {
      setError(err.message || 'login failed');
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
        <h1>Sign in</h1>
        <p className="sub">Welcome back. Pick up where you left off.</p>
        <form onSubmit={submit}>
          <div className="field">
            <label>Username</label>
            <input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" autoFocus required />
          </div>
          {error && <div className="auth-error">{error}</div>}
          <button className="primary" disabled={busy}>
            {busy ? <span className="spin" /> : 'Access'}
          </button>
        </form>
        <div className="auth-switch">
          No account yet? <Link to="/signup">Create one</Link>
        </div>
      </div>
    </div>
  );
}
