import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ApiError, api } from '../api/client.js';
import { speechPieces } from '../lib/speech.js';
import { mp3Seconds } from '../lib/mp3.js';

const SPEEDS = [0.75, 1, 1.25, 1.5, 1.75, 2];
const BUFFER_S = 20; // seconds of sound, as heard, needed before playing starts
const PARALLEL = 2;
// A moment of silence, played on the first press so the browser allows sound later.
const SILENCE = 'data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQIAAAAAAA==';
const NOT_A_START = 'a, button, img, video, pre, code, summary, input, textarea, select, label';
const SCROLL_KEYS = ['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '];

let audio = null; // the one Audio element of the page
let lastNumber = 0; // every start, stop or jump gets a new number
let voicesRequest = null;

const loadVoices = () => {
  voicesRequest ||= api.get('/tts/voices').catch(() => { voicesRequest = null; return {}; });
  return voicesRequest;
};

// Storage can be blocked; then the defaults are used.
const recall = (key) => { try { return localStorage.getItem(`cyberstudy-listen-${key}`); } catch { return null; } };
const remember = (key, value) => { try { localStorage.setItem(`cyberstudy-listen-${key}`, value); } catch { /* blocked */ } };

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The Listen button of one lesson section, with its player. */
export default function ListenPlayer({ lang, leaving }) {
  const slotRef = useRef(null); // always in the page, to find the lesson around it
  const barRef = useRef(null);
  const session = useRef(null); // everything about what is playing
  const [voices, setVoices] = useState(null);
  const [minutes, setMinutes] = useState(0);
  const [view, setView] = useState(null); // what the player shows; null when closed

  const lesson = () => {
    const body = slotRef.current?.closest('.reader-body');
    const root = body?.querySelector('.markdown');
    return root ? { body, root, titleEl: body.querySelector('.section-title h2') } : null;
  };
  const build = () => {
    const l = lesson();
    return l ? speechPieces(l.root, { lang, titleEl: l.titleEl }) : [];
  };

  useEffect(() => {
    let alive = true;
    loadVoices().then((v) => { if (alive) setVoices(v?.[lang] || null); });
    return () => { alive = false; };
  }, [lang]);

  useEffect(() => {
    if (!voices) return;
    const chars = build().reduce((sum, p) => sum + p.text.length, 0);
    setMinutes(chars ? Math.max(1, Math.round(chars / 900)) : 0);
  }, [voices]); // eslint-disable-line react-hooks/exhaustive-deps

  // ----- what the player shows -----
  const paragraph = (s) => s.paraOf[Math.min(s.pos, s.pieces.length - 1)];

  // Seconds of sound ready from the current piece on, without gaps.
  const readyFrom = (s) => {
    let seconds = 0;
    let i = s.pos;
    while (i < s.pieces.length && s.urls[i]) seconds += s.seconds[i++];
    return { seconds: seconds / s.rate, all: i >= s.pieces.length };
  };

  const show = () => {
    const s = session.current;
    if (!s) return;
    const waiting = s.gate && !s.ended && !s.error;
    setView({
      playing: s.intent === 'play' && !s.ended,
      waiting,
      ready: waiting ? Math.min(BUFFER_S, Math.floor(readyFrom(s).seconds)) : 0,
      para: paragraph(s),
      total: s.paras.length,
      rate: s.rate,
      voice: s.voice,
      error: s.error,
      ended: s.ended,
      following: s.following,
    });
  };

  // ----- highlight and follow -----
  const scrollToReading = (s) => {
    const el = s.marked;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const floor = window.innerHeight - (barRef.current?.offsetHeight || 60) - 16;
    const top = document.querySelector('.topbar')?.offsetHeight || 0;
    if (r.top >= top && r.bottom <= floor) return;
    el.scrollIntoView({
      block: r.height > floor - top ? 'start' : 'center',
      behavior: reducedMotion() ? 'instant' : 'smooth',
    });
  };

  const mark = (s) => {
    const el = s.ended ? null : s.paras[paragraph(s)].el;
    if (s.marked === el) return;
    s.marked?.classList.remove('is-reading');
    s.marked = el;
    el?.classList.add('is-reading');
    if (s.following) scrollToReading(s);
  };

  // ----- getting the sound -----
  const cancelRequests = (s) => {
    s.number = ++lastNumber;
    s.abort.abort();
    s.abort = new AbortController();
    s.flying.clear();
  };

  const fetchPiece = async (s, i) => {
    const { number } = s;
    s.flying.add(i);
    try {
      const blob = await api.audio({ text: s.pieces[i].text, lang, voice: s.voice }, s.abort.signal);
      const bytes = await blob.arrayBuffer();
      if (number !== s.number) return; // an answer for something that was left
      s.flying.delete(i);
      s.seconds[i] = mp3Seconds(bytes) || s.pieces[i].text.length / 15;
      s.urls[i] = URL.createObjectURL(blob);
    } catch (err) {
      if (number !== s.number) return;
      s.flying.delete(i);
      s.error = err instanceof ApiError ? err.message : 'Could not reach the server.';
    }
    pump();
  };

  // Every remaining piece of the section, in order, two at a time.
  const fetchAhead = (s) => {
    for (let i = s.pos; i < s.pieces.length && !s.error && s.flying.size < PARALLEL; i++) {
      if (!s.urls[i] && !s.flying.has(i)) fetchPiece(s, i);
    }
  };

  // ----- playing -----
  const play = (s) => {
    audio.play().catch((err) => {
      if (session.current !== s || err.name !== 'NotAllowedError') return;
      s.intent = 'pause';
      show();
    });
  };

  // Brings the sound and the screen in line with the session.
  function pump() {
    const s = session.current;
    if (!s) return;
    fetchAhead(s);
    if (!s.ended && s.loaded !== s.pos) {
      if (s.gate) {
        const { seconds, all } = readyFrom(s);
        // After an error, play what there is.
        if (s.urls[s.pos] && (all || seconds >= BUFFER_S || s.error)) s.gate = false;
      } else if (!s.urls[s.pos]) {
        s.gate = true; // the sound ran out: wait for a good stretch again
      }
      if (!s.gate) {
        s.loaded = s.pos;
        audio.src = s.urls[s.pos];
        audio.defaultPlaybackRate = s.rate;
        audio.playbackRate = s.rate;
        if (s.intent === 'play') play(s);
      }
    }
    mark(s);
    show();
  }

  const jump = (para, intent) => {
    const s = session.current;
    if (!s || para < 0 || para >= s.paras.length) return;
    cancelRequests(s);
    audio.pause();
    Object.assign(s, {
      pos: s.paras[para].first, loaded: -1, gate: true, ended: false, error: '', following: true,
      intent: intent || s.intent,
    });
    mark(s);
    scrollToReading(s);
    pump();
  };

  // ----- open and close -----
  const stop = useCallback(() => {
    const s = session.current;
    if (!s) return;
    session.current = null;
    cancelRequests(s);
    s.marked?.classList.remove('is-reading');
    audio.onended = null;
    audio.onerror = null;
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
    Object.values(s.urls).forEach((url) => URL.revokeObjectURL(url));
    setView(null);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const open = () => {
    const pieces = build();
    if (!pieces.length) return;
    const paras = [];
    const paraOf = pieces.map((p, i) => {
      if (paras.at(-1)?.el !== p.el) paras.push({ el: p.el, first: i });
      return paras.length - 1;
    });
    const rate = Number(recall('speed'));
    const voice = recall('voice');
    const s = {
      pieces, paras, paraOf, urls: {}, seconds: {}, flying: new Set(), abort: new AbortController(),
      number: ++lastNumber, pos: 0, loaded: -1, gate: true, ended: false, error: '', intent: 'play',
      following: true, marked: null,
      rate: SPEEDS.includes(rate) ? rate : 1,
      voice: voices.voices.some((v) => v.id === voice) ? voice : voices.default,
    };
    session.current = s;
    audio ||= new Audio();
    audio.preservesPitch = true;
    audio.onended = () => {
      if (s.loaded === -1) return; // the silent start
      s.loaded = -1;
      s.pos += 1;
      if (s.pos >= s.pieces.length) Object.assign(s, { ended: true, intent: 'pause', gate: false });
      pump();
    };
    audio.onerror = () => {
      if (s.loaded === -1) return;
      URL.revokeObjectURL(s.urls[s.loaded]);
      delete s.urls[s.loaded];
      Object.assign(s, { loaded: -1, gate: true, error: 'This piece could not be played.' });
      show();
    };
    audio.src = SILENCE;
    audio.play().catch(() => {});
    pump();
  };

  // ----- controls -----
  const togglePlay = () => {
    const s = session.current;
    if (!s) return;
    if (s.ended) return jump(0, 'play');
    s.intent = s.intent === 'play' ? 'pause' : 'play';
    if (s.intent === 'pause') audio.pause();
    else if (s.loaded === s.pos) play(s);
    pump();
  };

  const changeSpeed = (value) => {
    const s = session.current;
    if (!s) return;
    s.rate = value;
    remember('speed', value);
    audio.defaultPlaybackRate = value;
    audio.playbackRate = value;
    pump();
  };

  const changeVoice = (value) => {
    const s = session.current;
    if (!s) return;
    s.voice = value;
    remember('voice', value);
    Object.values(s.urls).forEach((url) => URL.revokeObjectURL(url));
    s.urls = {};
    jump(paragraph(s));
  };

  const tryAgain = () => {
    const s = session.current;
    if (!s) return;
    s.error = '';
    pump();
  };

  const backToReading = () => {
    const s = session.current;
    if (!s) return;
    s.following = true;
    scrollToReading(s);
    show();
  };

  // Stop when the section starts to leave, and when this button goes away.
  useEffect(() => { if (leaving) stop(); }, [leaving, stop]);
  useEffect(() => {
    window.addEventListener('pagehide', stop);
    return () => { window.removeEventListener('pagehide', stop); stop(); };
  }, [stop]);

  // While the player is open: click a paragraph to start there, and stop
  // following once the reader scrolls by hand.
  const isOpen = view !== null;
  useEffect(() => {
    if (!isOpen) return undefined;
    const body = lesson()?.body;

    const onClick = (e) => {
      const s = session.current;
      if (!s || e.target.closest(NOT_A_START) || window.getSelection()?.toString()) return;
      for (let el = e.target; el && el !== body; el = el.parentElement) {
        const para = s.paras.findIndex((p) => p.el === el);
        if (para !== -1) { jump(para, 'play'); return; }
      }
    };
    const onScroll = (e) => {
      const s = session.current;
      if (!s?.following || barRef.current?.contains(e.target)) return;
      if (e.type === 'keydown') {
        if (!SCROLL_KEYS.includes(e.key)) return;
        if (e.target.closest?.('input, textarea, select')) return;
        if (e.key === ' ' && e.target.closest?.('button, a, summary')) return;
      }
      s.following = false;
      show();
    };
    const events = ['wheel', 'touchmove', 'keydown'];
    body?.addEventListener('click', onClick);
    events.forEach((t) => window.addEventListener(t, onScroll, { passive: true }));

    // Room at the bottom of the page, and messages above the bar.
    const root = document.documentElement;
    const measure = () => root.style.setProperty('--player-h', `${barRef.current?.offsetHeight || 60}px`);
    const observer = new ResizeObserver(measure);
    if (barRef.current) observer.observe(barRef.current);
    measure();
    root.classList.add('listening-open');

    return () => {
      body?.removeEventListener('click', onClick);
      events.forEach((t) => window.removeEventListener(t, onScroll));
      observer.disconnect();
      root.classList.remove('listening-open');
      root.style.removeProperty('--player-h');
    };
  }, [isOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <span ref={slotRef}>
      {voices && minutes > 0 && (
        <button
          type="button"
          className={`small listen-btn${isOpen ? ' done' : ''}`}
          aria-pressed={isOpen}
          onClick={isOpen ? stop : open}
        >
          <span aria-hidden="true">▶</span> Listen · {minutes} min
        </button>
      )}

      {view && createPortal(
        <div ref={barRef} className="listen-bar" role="region" aria-label="Listen to this section" lang="en">
          <div className="listen-status" role="status">
            {view.error ? (
              <>{view.error} <button type="button" className="small" onClick={tryAgain}>Try again</button></>
            ) : view.ended ? 'Section finished'
              : view.waiting ? `Preparing… ${view.ready} of ${BUFFER_S} seconds` : ''}
          </div>
          {!view.following && !view.ended && (
            <div className="listen-status">
              <button type="button" className="small" onClick={backToReading}>Back to reading</button>
            </div>
          )}
          <button type="button" aria-label="Previous paragraph" title="Previous paragraph"
            onClick={() => jump(Math.max(0, paragraph(session.current) - 1))}>⏮</button>
          <button type="button" className="primary" aria-label={view.playing ? 'Pause' : 'Play'}
            title={view.playing ? 'Pause' : 'Play'} onClick={togglePlay}>
            {view.playing ? '❚❚' : '▶'}
          </button>
          <button type="button" aria-label="Next paragraph" title="Next paragraph"
            disabled={view.para >= view.total - 1}
            onClick={() => jump(paragraph(session.current) + 1)}>⏭</button>
          <span className="listen-count">{view.para + 1} / {view.total}</span>
          <select aria-label="Speed" value={view.rate} onChange={(e) => changeSpeed(Number(e.target.value))}>
            {SPEEDS.map((v) => <option key={v} value={v}>{v}×</option>)}
          </select>
          <select aria-label="Voice" value={view.voice} onChange={(e) => changeVoice(e.target.value)}>
            {voices.voices.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
          </select>
          <button type="button" aria-label="Close player" title="Close player" onClick={stop}>✕</button>
        </div>,
        document.body
      )}
    </span>
  );
}
