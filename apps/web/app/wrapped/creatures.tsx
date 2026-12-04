import type { wrapped } from "@umbra/core";

/**
 * Who you were on Sui this year, as a reef creature. The drawings are a few
 * shapes each, in the brand's colours, so they stay sharp at any size and
 * need no image files.
 */
export const PERSONAS: Record<wrapped.Persona, { name: string; line: string; tint: string }> = {
  builder: { name: "Coral Architect", line: "You didn't just swim here. You built part of the reef.", tint: "#ff8a5b" },
  trader: { name: "Reef Shark", line: "Always moving, always circling the next trade.", tint: "#14aeff" },
  farmer: { name: "Sea Turtle", line: "Slow, steady, and always grazing on yield.", tint: "#3fd6a4" },
  collector: { name: "Hermit Crab", line: "You can't pass a shiny shell without picking it up.", tint: "#ff6f7d" },
  explorer: { name: "Octopus", line: "Eight arms, and one in every app.", tint: "#a98bff" },
  sender: { name: "Dolphin", line: "Quick and social: you move money to people.", tint: "#5cc8ff" },
  nightdiver: { name: "Anglerfish", line: "While the reef sleeps, your light is on.", tint: "#ffd166" },
  drifter: { name: "Jellyfish", line: "You drifted through. The current will bring you back.", tint: "#ff9ad5" },
};

const EYE = (x: number, y: number, r = 5) => (
  <>
    <circle cx={x} cy={y} r={r} fill="#fff" />
    <circle cx={x + r * 0.25} cy={y} r={r * 0.5} fill="#06131f" />
  </>
);

export function Creature({ persona, size = 220 }: { persona: wrapped.Persona; size?: number }) {
  const c = PERSONAS[persona].tint;
  const dark = "rgba(6,19,31,.22)";
  let art: React.ReactNode;
  switch (persona) {
    case "trader":
      art = (
        <>
          <path d="M22 104 C50 62 128 56 170 100 C128 136 54 138 22 104 Z" fill={c} />
          <path d="M92 70 L112 30 L126 74 Z" fill={c} />
          <path d="M22 104 L-4 78 L6 104 L-4 132 Z" fill={c} />
          <path d="M96 122 L110 150 L124 120 Z" fill={dark} />
          <path d="M132 112 q14 8 26 -4" stroke="#06131f" strokeWidth="3" fill="none" strokeLinecap="round" />
          {EYE(142, 92)}
        </>
      );
      break;
    case "farmer":
      art = (
        <>
          <ellipse cx="42" cy="68" rx="20" ry="11" fill={c} transform="rotate(-30 42 68)" />
          <ellipse cx="42" cy="134" rx="20" ry="11" fill={c} transform="rotate(30 42 134)" />
          <ellipse cx="126" cy="62" rx="22" ry="11" fill={c} transform="rotate(30 126 62)" />
          <ellipse cx="126" cy="140" rx="22" ry="11" fill={c} transform="rotate(-30 126 140)" />
          <circle cx="156" cy="100" r="22" fill={c} />
          <ellipse cx="84" cy="100" rx="58" ry="46" fill={c} />
          <ellipse cx="84" cy="100" rx="44" ry="33" fill={dark} />
          <path d="M84 67 V133 M46 100 H122 M58 76 L110 124 M110 76 L58 124" stroke={c} strokeWidth="5" strokeLinecap="round" />
          {EYE(162, 94, 4.5)}
        </>
      );
      break;
    case "collector":
      art = (
        <>
          <path d="M30 96 C30 40 110 24 132 78 C140 98 120 122 84 122 H40 Z" fill={c} />
          <path d="M48 94 C52 60 96 50 112 82" stroke={dark} strokeWidth="8" fill="none" strokeLinecap="round" />
          <ellipse cx="116" cy="128" rx="38" ry="22" fill="#ffb199" />
          <circle cx="158" cy="96" r="15" fill="#ffb199" />
          <path d="M158 96 L176 84 L170 104 Z" fill="#06131f" opacity=".25" />
          <path d="M92 146 l-10 22 M112 150 l-2 24 M134 148 l10 22" stroke="#ffb199" strokeWidth="7" strokeLinecap="round" />
          <path d="M128 108 v-22 M142 110 v-24" stroke="#ffb199" strokeWidth="5" strokeLinecap="round" />
          {EYE(128, 82, 5)}
          {EYE(142, 82, 5)}
        </>
      );
      break;
    case "explorer":
      art = (
        <>
          <path d="M44 96 C44 40 136 40 136 96 C136 118 120 128 90 128 C60 128 44 118 44 96 Z" fill={c} />
          {[52, 72, 92, 112, 130].map((x, i) => (
            <path key={x} d={`M${x} 120 q${i % 2 ? 10 : -10} 22 0 40 q${i % 2 ? -8 : 8} 12 ${i % 2 ? 8 : -8} 20`} stroke={c} strokeWidth="13" fill="none" strokeLinecap="round" />
          ))}
          {EYE(74, 92, 7)}
          {EYE(106, 92, 7)}
          <path d="M82 110 q8 7 16 0" stroke="#06131f" strokeWidth="3" fill="none" strokeLinecap="round" />
        </>
      );
      break;
    case "sender":
      art = (
        <>
          <path d="M16 118 C40 60 120 50 158 86 L184 80 L164 102 C150 132 70 140 16 118 Z" fill={c} />
          <path d="M84 70 C92 48 108 40 118 42 C110 52 110 62 114 72 Z" fill={c} />
          <path d="M16 118 L-6 100 L4 122 L-4 142 Z" fill={c} />
          <path d="M46 122 C80 132 120 128 150 108" stroke="#fff" strokeWidth="9" fill="none" strokeLinecap="round" opacity=".5" />
          {EYE(136, 88, 4.5)}
        </>
      );
      break;
    case "nightdiver":
      art = (
        <>
          <path d="M96 56 C100 20 140 14 150 36" stroke="#8fa3b8" strokeWidth="4" fill="none" strokeLinecap="round" />
          <circle cx="152" cy="42" r="20" fill={c} opacity=".3" />
          <circle cx="152" cy="42" r="10" fill={c} />
          <path d="M28 108 C28 62 100 44 146 82 L166 104 L146 128 C100 166 28 152 28 108 Z" fill="#3b5873" />
          <path d="M28 108 L4 84 L12 108 L4 134 Z" fill="#3b5873" />
          <path d="M112 104 L122 118 L130 104 L138 118 L146 104 L154 114" stroke="#fff" strokeWidth="4" fill="none" strokeLinejoin="round" />
          {EYE(112, 84, 8)}
        </>
      );
      break;
    case "builder":
      art = (
        <>
          <path d="M90 176 V104 M90 136 C70 128 58 110 60 84 M90 122 C112 114 124 96 122 66 M60 100 C46 94 38 82 38 64 M122 88 C136 84 146 72 148 54 M90 104 C88 80 92 60 90 34" stroke={c} strokeWidth="15" fill="none" strokeLinecap="round" />
          {[
            [60, 84],
            [122, 66],
            [38, 64],
            [148, 54],
            [90, 34],
          ].map(([x, y]) => (
            <circle key={`${x}${y}`} cx={x} cy={y} r="10" fill="#fff" opacity=".85" />
          ))}
          <ellipse cx="90" cy="180" rx="56" ry="9" fill={dark} />
        </>
      );
      break;
    default:
      art = (
        <>
          <path d="M36 98 C36 30 144 30 144 98 C130 108 118 96 108 104 C98 112 82 112 72 104 C62 96 50 108 36 98 Z" fill={c} />
          {[56, 78, 102, 124].map((x, i) => (
            <path key={x} d={`M${x} 106 q${i % 2 ? 12 : -12} 22 0 42 q${i % 2 ? -10 : 10} 16 0 30`} stroke={c} strokeWidth="8" fill="none" strokeLinecap="round" opacity=".8" />
          ))}
          {EYE(74, 76, 6)}
          {EYE(106, 76, 6)}
        </>
      );
  }
  return (
    <svg width={size} height={size} viewBox="-10 0 200 200" role="img" aria-label={PERSONAS[persona].name}>
      {art}
    </svg>
  );
}
