import { useLanguage } from '../context/LanguageContext.jsx';

export default function LangSwitch() {
  const { lang, switchLang } = useLanguage();
  return (
    <div className="segmented lang-switch" role="group" aria-label="Lesson language">
      <button type="button" aria-pressed={lang === 'en'} aria-label="Lessons in English" onClick={() => switchLang('en')}>
        EN
      </button>
      <button type="button" aria-pressed={lang === 'bn'} aria-label="Lessons in Bangla" onClick={() => switchLang('bn')}>
        <span lang="bn">বাংলা</span>
      </button>
    </div>
  );
}
