import { useRef, useState } from 'react';
import { api } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useTheme } from '../context/ThemeContext.jsx';

export default function Settings() {
  const { user, updatePreferences } = useAuth();
  const { theme, setTheme, readingWidth: width, setReadingWidth: setWidth, fontScale, setFontScale } = useTheme();
  const [goal, setGoal] = useState(user?.dailyGoalSections || 5);
  const [msg, setMsg] = useState('');
  const fileRef = useRef(null);

  const save = async () => {
    // The theme/width/scale are already applied live via ThemeContext; here we persist to the account.
    await updatePreferences({ theme, dailyGoalSections: Number(goal), readingWidth: width, fontScale: Number(fontScale) });
    setMsg('Saved');
    setTimeout(() => setMsg(''), 1200);
  };

  const exportData = async () => {
    const data = await api.get('/me/export');
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `cyberstudy-progress-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const importData = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      const r = await api.post('/me/import', data);
      setMsg(`Imported ${r.applied} module records`);
    } catch (err) {
      setMsg(`Import failed: ${err.message}`);
    }
    setTimeout(() => setMsg(''), 2000);
  };

  const Segmented = ({ value, onChange, options, label }) => (
    <div className="segmented" role="group" aria-label={label}>
      {options.map(([v, text]) => (
        <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)}>{text}</button>
      ))}
    </div>
  );

  return (
    <div className="narrow-page">
      <header className="page-head">
        <span className="category">Preferences</span>
        <h1>Settings</h1>
        <p>Appearance and reading changes apply immediately. Save to keep them on your account.</p>
      </header>

      <div className="settings-grid">
        <section className="panel">
          <div className="panel-title"><h3>Appearance &amp; reading</h3></div>
          <div className="setting-row">
            <div className="info"><strong>Theme</strong><span>Dark matches the original library.</span></div>
            <div className="control">
              <Segmented label="Theme" value={theme} onChange={setTheme} options={[['dark', 'Dark'], ['light', 'Light']]} />
            </div>
          </div>
          <div className="setting-row">
            <div className="info"><strong>Reading width</strong><span>Width of the reader panel.</span></div>
            <div className="control">
              <Segmented
                label="Reading width"
                value={width}
                onChange={setWidth}
                options={[['narrow', 'Narrow'], ['normal', 'Normal'], ['wide', 'Wide']]}
              />
            </div>
          </div>
          <div className="setting-row">
            <div className="info"><strong>Font scale · {Number(fontScale).toFixed(2)}×</strong><span>Size of module text in the reader.</span></div>
            <div className="control">
              <input
                type="range"
                min="0.8"
                max="1.4"
                step="0.05"
                value={fontScale}
                onChange={(e) => setFontScale(e.target.value)}
                aria-label="Font scale"
              />
            </div>
          </div>
        </section>

        <section className="panel">
          <div className="panel-title"><h3>Study goal</h3></div>
          <div className="setting-row">
            <div className="info"><strong>Daily goal</strong><span>Sections to read per day.</span></div>
            <div className="control">
              <input type="number" min="1" max="100" value={goal} onChange={(e) => setGoal(e.target.value)} aria-label="Daily goal (sections)" />
            </div>
          </div>
        </section>

        <div className="row">
          <button type="button" className="primary" onClick={save}>Save settings</button>
          {msg && <span className="tag ok" role="status">{msg}</span>}
        </div>

        <section className="panel">
          <div className="panel-title"><h3>Backup &amp; restore</h3></div>
          <p className="muted" style={{ fontSize: '.82rem' }}>Export your progress as JSON, or import it on another machine.</p>
          <div className="row wrap">
            <button type="button" onClick={exportData}>Export progress</button>
            <button type="button" onClick={() => fileRef.current?.click()}>Import progress</button>
            <input ref={fileRef} type="file" accept="application/json" onChange={importData} hidden />
          </div>
        </section>

        <section className="panel">
          <div className="panel-title"><h3>Account</h3></div>
          <div className="muted" style={{ fontSize: '.82rem' }}>{user?.displayName} · {user?.email}</div>
        </section>
      </div>
    </div>
  );
}
