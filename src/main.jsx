import { StrictMode, useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import FrozenValley from "./FrozenValley.jsx";
import { ActivityIcon, getActivityMeta } from "./ActivityIcons.jsx";
import "./styles.css";

const TIMED_EFFECT_MS = 45_000;

function formatRelativeTime(ts) {
  if (!ts) return "just now";
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 10) return "just now";
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return `${Math.floor(diffHr / 24)}d ago`;
}

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <main className="app-shell">
      <ValleyExperience />
    </main>
  </StrictMode>,
);

function ValleyExperience() {
  const [riverGlow, setRiverGlow] = useState(false);
  const [showAurora, setShowAurora] = useState(false);
  const [snow, setSnow] = useState(false);
  const [glowTreeRequest, setGlowTreeRequest] = useState(0);
  const [avalancheRequest, setAvalancheRequest] = useState(0);
  const [firstPersonMode, setFirstPersonMode] = useState(false);
  const [activities, setActivities] = useState([]);
  const [activityOpen, setActivityOpen] = useState(false);
  const effectTimersRef = useRef({});

  const triggerSceneAction = useCallback((action) => {
    const timers = effectTimersRef.current;
    const activateTimed = (key, setter) => {
      setter(true);
      if (timers[key]) clearTimeout(timers[key]);
      timers[key] = setTimeout(() => {
        setter(false);
        delete timers[key];
      }, TIMED_EFFECT_MS);
    };

    switch (action) {
      case "avalanche":
        setAvalancheRequest((request) => request + 1);
        break;
      case "aurora":
        activateTimed("aurora", setShowAurora);
        break;
      case "snow":
        activateTimed("snow", setSnow);
        break;
      case "glowTree":
        setGlowTreeRequest((request) => request + 1);
        break;
      case "glowRiver":
        activateTimed("glowRiver", setRiverGlow);
        break;
      default:
        break;
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/events?history=1")
      .then((res) => (res.ok ? res.json() : null))
      .then((payload) => {
        if (!cancelled && Array.isArray(payload?.activities)) {
          setActivities(payload.activities.slice(0, 50));
        }
      })
      .catch(() => {});

    const timers = effectTimersRef.current;
    const source = new EventSource("/api/events");
    const onSceneAction = (event) => {
      let data;
      try {
        data = JSON.parse(event.data);
      } catch {
        return;
      }
      if (data?.action) {
        const entry = {
          id: data.id || `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          ...data,
        };
        setActivities((prev) => {
          if (entry.id && prev.some((item) => item.id === entry.id)) {
            return prev;
          }
          return [entry, ...prev].slice(0, 50);
        });
      }
      triggerSceneAction(data?.action);
    };

    source.addEventListener("scene-action", onSceneAction);
    return () => {
      cancelled = true;
      source.removeEventListener("scene-action", onSceneAction);
      source.close();
      Object.values(timers).forEach(clearTimeout);
    };
  }, [triggerSceneAction]);

  const replayActivity = (item) => {
    triggerSceneAction(item.action);
    setActivityOpen(false);
  };

  useEffect(() => {
    if (!activityOpen) return;
    const onKeyDown = (event) => {
      if (event.key === "Escape") setActivityOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activityOpen]);

  const setMoveKey = (event, code, pressed) => {
    event.preventDefault();
    window.dispatchEvent(
      new CustomEvent("valley-move", { detail: { code, pressed } }),
    );
    if (pressed) event.currentTarget.setPointerCapture(event.pointerId);
  };

  const hideBootSplash = () => {
    const splash = document.getElementById("boot");
    if (!splash) return;
    splash.classList.add("is-hidden");
    setTimeout(() => splash.remove(), 900);
  };

  const toggleExplore = (event) => {
    // The button keeps focus after a click; Space (jump) / Enter would then re-activate it.
    event?.currentTarget?.blur?.();
    if (firstPersonMode) {
      if (document.pointerLockElement) document.exitPointerLock();
      setFirstPersonMode(false);
      return;
    }
    const canvas = document.querySelector(".valley-renderer");
    const lockRequest = canvas?.requestPointerLock?.();
    lockRequest?.catch?.(() => {});
    setFirstPersonMode(true);
  };

  return (
    <>
      <FrozenValley
        riverGlow={riverGlow}
        showAurora={showAurora}
        snow={snow}
        glowTreeRequest={glowTreeRequest}
        avalancheRequest={avalancheRequest}
        firstPersonMode={firstPersonMode}
        onExitExplore={() => setFirstPersonMode(false)}
        onReady={hideBootSplash}
      />
      {firstPersonMode && (
        <>
          <div className="explore-hud" aria-live="polite">
            <span className="explore-hud__desktop">
              WASD move · Mouse look · Shift sprint · Space jump · Esc exit
            </span>
            <span className="explore-hud__mobile">
              Drag to look · Use pad to move
            </span>
          </div>
          <div className="explore-crosshair" aria-hidden="true">
            +
          </div>
          <div className="touch-explore-pad" aria-label="Touch movement pad">
            <button
              type="button"
              className="pad-up"
              aria-label="Move forward"
              onPointerDown={(event) => setMoveKey(event, "KeyW", true)}
              onPointerUp={(event) => setMoveKey(event, "KeyW", false)}
              onPointerCancel={(event) => setMoveKey(event, "KeyW", false)}
              onLostPointerCapture={(event) => setMoveKey(event, "KeyW", false)}
            >
              ↑
            </button>
            <button
              type="button"
              className="pad-left"
              aria-label="Move left"
              onPointerDown={(event) => setMoveKey(event, "KeyA", true)}
              onPointerUp={(event) => setMoveKey(event, "KeyA", false)}
              onPointerCancel={(event) => setMoveKey(event, "KeyA", false)}
              onLostPointerCapture={(event) => setMoveKey(event, "KeyA", false)}
            >
              ←
            </button>
            <button
              type="button"
              className="pad-down"
              aria-label="Move backward"
              onPointerDown={(event) => setMoveKey(event, "KeyS", true)}
              onPointerUp={(event) => setMoveKey(event, "KeyS", false)}
              onPointerCancel={(event) => setMoveKey(event, "KeyS", false)}
              onLostPointerCapture={(event) => setMoveKey(event, "KeyS", false)}
            >
              ↓
            </button>
            <button
              type="button"
              className="pad-right"
              aria-label="Move right"
              onPointerDown={(event) => setMoveKey(event, "KeyD", true)}
              onPointerUp={(event) => setMoveKey(event, "KeyD", false)}
              onPointerCancel={(event) => setMoveKey(event, "KeyD", false)}
              onLostPointerCapture={(event) => setMoveKey(event, "KeyD", false)}
            >
              →
            </button>
          </div>
        </>
      )}
      <button
        className={`effect-toggle activity-button${activityOpen ? " is-active" : ""}`}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={activityOpen}
        onClick={(event) => {
          event.currentTarget.blur();
          if (document.pointerLockElement) document.exitPointerLock?.();
          setActivityOpen((open) => !open);
        }}
      >
        <span className="activity-button__dot" aria-hidden="true" />
        Activity
        {activities.length > 0 && (
          <span className="activity-button__count">{activities.length}</span>
        )}
      </button>

      {activityOpen && (
        <div
          className="activity-backdrop"
          role="presentation"
          onClick={() => setActivityOpen(false)}
        >
          <section
            className="activity-popup"
            role="dialog"
            aria-modal="true"
            aria-labelledby="activity-dialog-title"
            onClick={(event) => event.stopPropagation()}
          >
            <header className="activity-popup__header">
              <div>
                <h2 id="activity-dialog-title" className="activity-popup__title">
                  Valley Activity
                </h2>
                <p className="activity-popup__subtitle">
                  Click any event to replay it in the valley
                </p>
              </div>
              <button
                type="button"
                className="activity-popup__close"
                aria-label="Close activity popup"
                onClick={() => setActivityOpen(false)}
              >
                ✕
              </button>
            </header>

            <div className="activity-popup__body">
              {activities.length === 0 ? (
                <div className="activity-empty">
                  <div className="activity-empty__icons">
                    {["avalanche", "aurora", "snow", "glowTree", "glowRiver"].map(
                      (action) => (
                        <ActivityIcon key={action} action={action} size={38} />
                      ),
                    )}
                  </div>
                  <p className="activity-empty__title">No activity yet</p>
                  <p className="activity-empty__hint">
                    Open an issue, pull request, star, fork, or push to the repository to
                    see events appear here.
                  </p>
                </div>
              ) : (
                <ul className="activity-list">
                  {activities.map((item) => {
                    const meta = getActivityMeta(item.action);
                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          className="activity-item"
                          onClick={() => replayActivity(item)}
                          title={`Replay ${meta.label}`}
                        >
                          <div className="activity-item__icon">
                            <ActivityIcon action={item.action} size={44} />
                          </div>
                          <div className="activity-item__content">
                            <div className="activity-item__top">
                              <span className="activity-item__title">
                                {item.title || meta.label}
                              </span>
                              <span
                                className="activity-item__badge"
                                style={{ "--badge-accent": meta.accent }}
                              >
                                {meta.label}
                              </span>
                            </div>
                            <div className="activity-item__meta">
                              <span className="activity-item__detail">
                                {item.detail || meta.source}
                              </span>
                              <span className="activity-item__time">
                                {item.actor ? `@${item.actor} · ` : ""}
                                {formatRelativeTime(item.timestamp)}
                              </span>
                            </div>
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </section>
        </div>
      )}

      <div className="effect-controls" aria-label="Scene controls">
        <button
          className={`effect-toggle${firstPersonMode ? " is-active" : ""}`}
          type="button"
          aria-pressed={firstPersonMode}
          onClick={toggleExplore}
        >
          <span className="effect-toggle__icon" aria-hidden="true">
            ⌖
          </span>
          {firstPersonMode ? "Exit Explore" : "Explore"}
        </button>
      </div>
    </>
  );
}
