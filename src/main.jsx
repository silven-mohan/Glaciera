import { StrictMode, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import FrozenValley from "./FrozenValley.jsx";
import "./styles.css";

const TIMED_EFFECT_MS = 45_000;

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
  const effectTimersRef = useRef({});

  useEffect(() => {
    const timers = effectTimersRef.current;
    const activateTimed = (key, setter) => {
      setter(true);
      if (timers[key]) clearTimeout(timers[key]);
      timers[key] = setTimeout(() => {
        setter(false);
        delete timers[key];
      }, TIMED_EFFECT_MS);
    };

    const source = new EventSource("/api/events");
    const onSceneAction = (event) => {
      let data;
      try {
        data = JSON.parse(event.data);
      } catch {
        return;
      }
      switch (data?.action) {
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
    };

    source.addEventListener("scene-action", onSceneAction);
    return () => {
      source.removeEventListener("scene-action", onSceneAction);
      source.close();
      Object.values(timers).forEach(clearTimeout);
    };
  }, []);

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
