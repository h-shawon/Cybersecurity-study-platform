import { useRef, useState } from 'react';
import { api } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useTheme } from '../context/ThemeContext.jsx';
import { useLanguage } from '../context/LanguageContext.jsx';
import LangSwitch from '../components/LangSwitch.jsx';

export default function Settings() {
  const { user, updatePreferences } = useAuth();
  const { theme, setTheme, readingWidth: width, setReadingWidth: setWidth, fontScale, setFontScale } = useTheme();
  const [goal, setGoal] = useState(user?.dailyGoalSections || 5);
  const [msg, setMsg] = useState('');
  const { lang } = useLanguage();
  const [pending, setPending] = useState(null); // a file waiting for "which site?"
  const [report, setReport] = useState(''); // outcome of the last import
  const fileRef = useRef(null);

  const save = async () => {
    // The theme/width/scale are already applied live via ThemeContext; here we persist to the account.
    await updatePreferences({ theme, dailyGoalSections: Number(goal), readingWidth: width, fontScale: Number(fontScale), contentLang: lang });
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

  const sendImport = async (data) => {
    setPending(null);
    setReport('Importing…');
    try {
      const r = await api.post('/me/import', data);
      const long = r.notesNotMerged?.length
        ? ` Notes too long to merge (yours were kept): ${r.notesNotMerged.join(', ')}.`
        : '';
      setReport(`Imported ${r.applied} module records.${long}`);
      window.dispatchEvent(new Event('cyber-progress'));
    } catch (err) {
      if (err.data?.needsSource) {
        setReport('');
        setPending(data);
      } else {
        setReport(`Import failed: ${err.message}`);
      }
    }
  };

  const importData = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // so the same file can be chosen again
    if (!file) return;
    try {
      await sendImport(JSON.parse(await file.text()));
    } catch {
      setReport('Import failed: that file is not a progress export');
    }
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
          <div className="panel-title"><h3>Lessons</h3></div>
          <div className="setting-row">
            <div className="info"><strong>Lesson language</strong><span>Menus and buttons stay in English.</span></div>
            <div className="control"><LangSwitch /></div>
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
          <p className="muted" style={{ fontSize: '.82rem' }}>Export your progress as JSON, or import it on another machine.
            Exports from the English and Bangla sites can be imported too.
          </p>
          <div className="row wrap">
            <button type="button" onClick={exportData}>Export progress</button>
            <button type="button" onClick={() => fileRef.current?.click()}>Import progress</button>
            <input ref={fileRef} type="file" accept="application/json" onChange={importData} hidden />
          </div>
          {pending && (
            <div className="import-source" role="group" aria-label="Which site is this file from?">
              <strong>Which site is this file from?</strong>
              <div className="row wrap">
                <button type="button" onClick={() => sendImport({ ...pending, source: 'en' })}>English site</button>
                <button type="button" onClick={() => sendImport({ ...pending, source: 'bn' })}>Bangla site</button>
                <button type="button" className="ghost" onClick={() => setPending(null)}>Cancel</button>
              </div>
            </div>
          )}
          {report && <p className="muted import-report" role="status">{report}</p>}
        </section>

        <section className="panel">
          <div className="panel-title"><h3>Account</h3></div>
          <div className="muted" style={{ fontSize: '.82rem' }}>{user?.displayName} · {user?.email}</div>
        </section>
      </div>
    </div>
  );
}
