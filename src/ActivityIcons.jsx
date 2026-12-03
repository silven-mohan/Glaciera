const META = {
  avalanche: {
    label: "Avalanche",
    source: "New Issue",
    accent: "#ff7e5f",
  },
  aurora: {
    label: "Aurora",
    source: "New PR",
    accent: "#3cf5a9",
  },
  snow: {
    label: "Snow",
    source: "New Star",
    accent: "#ffd54f",
  },
  glowTree: {
    label: "Glow Tree",
    source: "New Fork",
    accent: "#ffb830",
  },
  glowRiver: {
    label: "Glow River",
    source: "New Push",
    accent: "#40d2ff",
  },
};

export function getActivityMeta(action) {
  return (
    META[action] || {
      label: action || "Event",
      source: "Webhook",
      accent: "#9ecbff",
    }
  );
}

/**
 * Sharp, cartoonish vector icon for each repository-triggered scene action.
 */
export function ActivityIcon({ action, size = 40 }) {
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 48 48",
    fill: "none",
    xmlns: "http://www.w3.org/2000/svg",
    "aria-hidden": true,
  };

  if (action === "avalanche") {
    return (
      <svg {...common}>
        <rect x="2" y="2" width="44" height="44" rx="13" fill="#17304d" stroke="#0b1726" strokeWidth="2.4" />
        {/* Alpine mountain ridge */}
        <path
          d="M5 40 L19 13 L29 27 L34 21 L43 40 Z"
          fill="#5f86ad"
          stroke="#0b1726"
          strokeWidth="2.4"
          strokeLinejoin="round"
        />
        {/* Snowy mountain cap */}
        <path
          d="M19 13 L13 24 L18 22 L22 25 L25 22 Z"
          fill="#f2f9ff"
          stroke="#0b1726"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        {/* Motion streaks */}
        <path d="M23 19 L30 26 M26 14 L34 21" stroke="#b9e6ff" strokeWidth="2.2" strokeLinecap="round" />
        {/* Tumbling cartoon snowballs */}
        <circle cx="30" cy="28" r="5.2" fill="#ffffff" stroke="#0b1726" strokeWidth="2.2" />
        <path d="M28 29.5 A3 3 0 0 0 33 27.5" stroke="#8ec8f6" strokeWidth="1.8" strokeLinecap="round" />
        <circle cx="37" cy="34" r="4.2" fill="#ffffff" stroke="#0b1726" strokeWidth="2.2" />
        <circle cx="24" cy="35.5" r="3.6" fill="#e9f6ff" stroke="#0b1726" strokeWidth="2.1" />
        {/* Puff cloud */}
        <path
          d="M20 41 C18 37, 23 34, 27 36 C29 33, 36 34, 38 38 C41 38, 42 41, 39 42 H21 Z"
          fill="#ffffff"
          stroke="#0b1726"
          strokeWidth="2"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  if (action === "aurora") {
    return (
      <svg {...common}>
        <rect x="2" y="2" width="44" height="44" rx="13" fill="#0d2238" stroke="#081320" strokeWidth="2.4" />
        {/* Cartoon aurora ribbons */}
        <path
          d="M7 28 C12 12, 21 31, 27 14 C31 5, 38 14, 41 19 L41 29 C35 24, 30 16, 25 26 C19 37, 12 24, 7 34 Z"
          fill="#3bf7aa"
          stroke="#081320"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        <path
          d="M11 22 C16 10, 24 23, 30 12 C34 8, 38 12, 40 16"
          stroke="#9efeff"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
        <path
          d="M9 17 C14 9, 22 17, 29 9"
          stroke="#b983ff"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
        {/* Crisp cartoon sparkles */}
        <path d="M13 11 L14.2 13.8 L17 15 L14.2 16.2 L13 19 L11.8 16.2 L9 15 L11.8 13.8 Z" fill="#fff6b3" stroke="#081320" strokeWidth="1.4" strokeLinejoin="round" />
        <circle cx="36" cy="34" r="2" fill="#ffffff" />
      </svg>
    );
  }

  if (action === "snow") {
    return (
      <svg {...common}>
        <rect x="2" y="2" width="44" height="44" rx="13" fill="#173357" stroke="#0b1726" strokeWidth="2.4" />
        {/* Cartoon golden star */}
        <path
          d="M21 8 L24.6 15.6 L33 16.7 L26.8 22.5 L28.4 30.8 L21 26.8 L13.6 30.8 L15.2 22.5 L9 16.7 L17.4 15.6 Z"
          fill="#ffd644"
          stroke="#0b1726"
          strokeWidth="2.3"
          strokeLinejoin="round"
        />
        <path d="M19 14 L21 11 L22.5 14" stroke="#fff7bf" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        {/* Sharp cartoon snowflake */}
        <g stroke="#e6f8ff" strokeWidth="2.4" strokeLinecap="round">
          <path d="M34 25 V39 M27 32 H41 M29.2 27.2 L38.8 36.8 M38.8 27.2 L29.2 36.8" stroke="#0b1726" strokeWidth="4.2" />
          <path d="M34 25 V39 M27 32 H41 M29.2 27.2 L38.8 36.8 M38.8 27.2 L29.2 36.8" />
        </g>
        <circle cx="11" cy="34" r="2.2" fill="#ffffff" stroke="#0b1726" strokeWidth="1.5" />
      </svg>
    );
  }

  if (action === "glowTree") {
    return (
      <svg {...common}>
        <rect x="2" y="2" width="44" height="44" rx="13" fill="#1b2b44" stroke="#0b1726" strokeWidth="2.4" />
        {/* Warm glow aura rays */}
        <path d="M24 6 V9 M13 13 L15 15 M35 13 L33 15 M9 24 H12 M36 24 H39" stroke="#ffe57f" strokeWidth="2.2" strokeLinecap="round" />
        {/* Trunk */}
        <rect x="21" y="34" width="6" height="8" rx="1.5" fill="#9c5928" stroke="#0b1726" strokeWidth="2.2" />
        {/* Glowing cartoon pine tiers */}
        <path
          d="M24 9 L33 20 H28 L36 28 H30 L38 35 H10 L18 28 H12 L20 20 H15 Z"
          fill="#ffc933"
          stroke="#0b1726"
          strokeWidth="2.3"
          strokeLinejoin="round"
        />
        <path d="M24 12 L28 19 H20 Z" fill="#fff199" />
        <circle cx="24" cy="9" r="2.3" fill="#ffffff" stroke="#0b1726" strokeWidth="1.6" />
      </svg>
    );
  }

  // glowRiver (push)
  return (
    <svg {...common}>
      <rect x="2" y="2" width="44" height="44" rx="13" fill="#102b46" stroke="#081524" strokeWidth="2.4" />
      {/* Cartoon snowy river banks */}
      <path d="M5 35 C12 29, 17 20, 22 14 L5 14 Z" fill="#cbe5fb" stroke="#081524" strokeWidth="2" strokeLinejoin="round" />
      <path d="M43 35 C37 28, 32 22, 29 14 L43 14 Z" fill="#cbe5fb" stroke="#081524" strokeWidth="2" strokeLinejoin="round" />
      {/* Glowing frozen river ribbon */}
      <path
        d="M22 10 C19 18, 29 22, 19 30 C14 34, 15 39, 18 42 H34 C30 37, 36 31, 29 24 C23 18, 28 14, 27 10 Z"
        fill="#39cbff"
        stroke="#081524"
        strokeWidth="2.3"
        strokeLinejoin="round"
      />
      <path d="M24 14 C22 20, 28 24, 22 31 C19 34, 20 37, 22 39" stroke="#d9fbff" strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="34" cy="14" r="2" fill="#9df2ff" stroke="#081524" strokeWidth="1.4" />
    </svg>
  );
}
