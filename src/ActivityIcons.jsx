import auroraIcon from "./assets/icons/aurora.svg";
import avalancheIcon from "./assets/icons/avalanche.svg";
import glowTreeIcon from "./assets/icons/glowing-pine-tree.svg";
import glowRiverIcon from "./assets/icons/glowing-river.svg";
import snowIcon from "./assets/icons/snowfall-golden-star.svg";

const META = {
  avalanche: {
    label: "Avalanche",
    source: "New Issue",
    accent: "#ff7e5f",
    icon: avalancheIcon,
  },
  aurora: {
    label: "Aurora",
    source: "New PR",
    accent: "#3cf5a9",
    icon: auroraIcon,
  },
  snow: {
    label: "Snow",
    source: "New Star",
    accent: "#ffd54f",
    icon: snowIcon,
  },
  glowTree: {
    label: "Glow Tree",
    source: "New Fork",
    accent: "#ffb830",
    icon: glowTreeIcon,
  },
  glowRiver: {
    label: "Glow River",
    source: "New Push",
    accent: "#40d2ff",
    icon: glowRiverIcon,
  },
};

export function getActivityMeta(action) {
  return (
    META[action] || {
      label: action || "Event",
      source: "Webhook",
      accent: "#9ecbff",
      icon: snowIcon,
    }
  );
}

/**
 * Render the custom SVG icon for each repository-triggered scene action.
 */
export function ActivityIcon({ action, size = 40 }) {
  const meta = getActivityMeta(action);
  return (
    <img
      src={meta.icon}
      alt=""
      width={size}
      height={size}
      className="activity-item__img"
      aria-hidden="true"
      draggable={false}
    />
  );
}
