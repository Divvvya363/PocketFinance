// Pixel-art sprites drawn with SVG rects only (no image files).
import { t } from "../store.js";

const PAL = {
  k: "#1a1a4a", b: "#2540b8", B: "#5a78e8", p: "#ff6fa5", P: "#d94c86", c: "#fff8e7", C: "#efe3c4",
  y: "#ffd23f", o: "#f28c28", g: "#4dc66a", G: "#236548", l: "#b6f03c", r: "#e8344e", w: "#ffffff",
  n: "#8c5738", N: "#68432f", t: "#2bb5a0", T: "#1c7f70", s: "#d79a6b", S: "#a86a40", h: "#2a1a14",
  x: "#9aa0b5", X: "#5f6580", v: "#8f5bd6",
};

// Turns rows of palette characters into merged horizontal rect runs.
export function PixelGrid({ rows, size = 4, className, title, style }) {
  const width = Math.max(...rows.map((row) => row.length));
  const rects = [];
  rows.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      const char = row[x];
      if (char === "." || !PAL[char]) { x += 1; continue; }
      let run = 1;
      while (row[x + run] === char) run += 1;
      rects.push(<rect key={`${x}-${y}`} x={x} y={y} width={run} height={1} fill={PAL[char]} />);
      x += run;
    }
  });
  return (
    <svg className={className} style={style} viewBox={`0 0 ${width} ${rows.length}`} width={width * size} height={rows.length * size}
      shapeRendering="crispEdges" role={title ? "img" : undefined} aria-label={title} aria-hidden={title ? undefined : true}>
      {rects}
    </svg>
  );
}

const ANNA = [
  "...hhhhh...",
  "..hhhhhhh..",
  ".hhsssssh..",
  ".hsksssksh.",
  ".hsssssssh.",
  ".hhsspsshh.",
  "..hhssshh..",
  "...ppppp...",
  "..ppppppp..",
  ".sppcpcpps.",
  ".sppppppps.",
  "...bbbbb...",
  "...bb.bb...",
  "...kk.kk...",
];
const DIDI = [
  "...hhhhh...",
  "..hhhhhhhh.",
  ".hhsssssh.h",
  ".hsksssks.h",
  ".hsssssss..",
  "..ssspsss..",
  "...sssss...",
  "..ttttttt..",
  ".tttwyttt..",
  ".stttttts..",
  ".stttttts..",
  "...ttttt...",
  "...tt.tt...",
  "...kk.kk...",
];
const LUCKY = [
  "..kkkkkkk..",
  "..kkkkkkk..",
  ".kkkkkkkkk.",
  "..sssssss..",
  "..kkksskk..",
  "..ssssss...",
  "..ssrrrs...",
  "...sssss...",
  "..yyyyyyy..",
  ".yyywrwyyy.",
  ".syyyryyys.",
  "..yyyyyyy..",
  "..yy...yy..",
  "..kk...kk..",
];
const RAVI = [
  "...hhhhh...",
  "..hhhhhhh..",
  "..hsssssh..",
  "..sksssks..",
  "..sssssss..",
  "...sspss...",
  "....sss....",
  "..ooooooo..",
  ".sooooooos.",
  ".sooooooos.",
  "...bbbbb...",
  "...bb.bb...",
  "...bb.bb...",
  "...kk.kk...",
];
const RIYA = [
  "...hhhhh...",
  "..hhhhhhh..",
  ".hhsssssh..",
  ".hsksssksh.",
  ".hsssssssh.",
  ".hhsspssh..",
  ".h..sss..h.",
  "..vvvvvvv..",
  ".svvvvvvvs.",
  ".svvvvvvvs.",
  "..vvvvvvv..",
  "..vvvvvvv..",
  "...ss.ss...",
  "...kk.kk...",
];
const BUNNY = [
  ".w...w.",
  ".wp..wp",
  ".wp..wp",
  ".wwwwww",
  "wwkwwkw",
  "wwwppww",
  ".wwwwww",
  "wwwwwww",
  ".ww.ww.",
];
const SUNFLOWER = [
  "..y.y.y..",
  ".yyyyyyy.",
  "yyynnnyyy",
  ".yynNnyy.",
  "yyynnnyyy",
  ".yyyyyyy.",
  "..y.g.y..",
  "....g....",
  "..ggg....",
  "....g.gg.",
  "....ggg..",
  "....g....",
  "....g....",
];
const TRUCK = [
  "..............kkkk....",
  ".pppppppppppp.kccck...",
  ".pcccccccccccpkcBBck..",
  ".pcyyyroyyyccpkcBBcck.",
  ".pcccccccccccpkcccccck",
  ".pppppppppppppppppppppk",
  ".PPPPPPPPPPPPPPPPPPPPk",
  "..kkk..........kkk....",
  ".kxxxk........kxxxk...",
  "..kkk..........kkk....",
];
const AUTO = [
  "....kkkkkkkk....",
  "...kyyyyyyyyk...",
  "..kyBBBkyyyyyk..",
  "..kyBBBkyyyyyk..",
  ".kgggggggggggggk",
  ".kgggggggggggggk",
  "..kkk.......kkk.",
  ".kxxxk.....kxxxk",
  "..kkk.......kkk.",
];
const SEWING = [
  "..kkkkkkkkk...",
  ".kccccccccck..",
  ".kckkkkkkkck..",
  ".kck.....kck..",
  ".kck.....kckx.",
  ".kck.....kkkx.",
  "kkkkkkkkkkkkkk",
  "kpppppppppppk.",
];
const LAPTOP = [
  "..kkkkkkkkkk..",
  "..kBBBBBBBBk..",
  "..kBttttttBk..",
  "..kBBBBBBBBk..",
  "..kkkkkkkkkk..",
  "kxxxxxxxxxxxxk",
  "kkkkkkkkkkkkkk",
];
const CAP = [
  "......k......",
  "..kkkkkkkkk..",
  "kkkkkkkkkkkkk",
  "..kkkkkkkkk.y",
  "...kkkkkkk..y",
  "...kkkkkkk..y",
];
const PADLOCK = [
  "..kkk..",
  ".k...k.",
  ".k...k.",
  "kkkkkkk",
  "kyyyyyk",
  "kyykyyk",
  "kyyyyyk",
  "kkkkkkk",
];
export const Anna = (props) => <PixelGrid rows={ANNA} title={t("Anna")} {...props} />;
export const BankDidi = (props) => <PixelGrid rows={DIDI} title={t("Bank Didi")} {...props} />;
export const MrLucky = (props) => <PixelGrid rows={LUCKY} title={t("Mr. Lucky")} {...props} />;
export const Bunny = (props) => <PixelGrid rows={BUNNY} {...props} />;
export const Sunflower = (props) => <PixelGrid rows={SUNFLOWER} {...props} />;
export const FoodTruck = (props) => <PixelGrid rows={TRUCK} {...props} />;
export const AutoRickshaw = (props) => <PixelGrid rows={AUTO} title={t("Auto-rickshaw")} {...props} />;
export const SewingMachine = (props) => <PixelGrid rows={SEWING} title={t("Sewing machine")} {...props} />;
export const Padlock = (props) => <PixelGrid rows={PADLOCK} title={t("Locked")} {...props} />;

export const CHARACTER_SPRITES = { anna: Anna, bankDidi: BankDidi, mrLucky: MrLucky };

// Buildings: 48x48 viewBox, built from rects for a chunky pixel look.
function Building({ children, label, size = 132 }) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} shapeRendering="crispEdges" aria-hidden="true">
      {children}
      {label && (
        <text x="24" y="21.6" textAnchor="middle" fontFamily="'Press Start 2P', monospace" fontSize="3.4" fill={PAL.k}>{label}</text>
      )}
    </svg>
  );
}

function SteppedRoof({ color, dark, top = 6, base = 20 }) {
  const steps = [];
  for (let i = 0; i <= (base - top) / 2; i += 1) {
    const y = top + i * 2;
    const half = 4 + i * 2.6;
    steps.push(<rect key={i} x={24 - half} y={y} width={half * 2} height={2} fill={i % 2 ? color : dark} />);
  }
  return <>{steps}</>;
}

export function HomeBuilding(props) {
  return (
    <Building {...props}>
      <SteppedRoof color={PAL.p} dark={PAL.P} top={6} base={20} />
      <rect x="9" y="22" width="30" height="22" fill={PAL.c} stroke={PAL.b} strokeWidth="1" />
      <rect x="20" y="31" width="8" height="13" fill={PAL.b} />
      <rect x="26" y="37" width="1" height="2" fill={PAL.y} />
      <rect x="12" y="26" width="6" height="6" fill={PAL.B} stroke={PAL.b} strokeWidth="1" />
      <rect x="30" y="26" width="6" height="6" fill={PAL.B} stroke={PAL.b} strokeWidth="1" />
      <rect x="41" y="34" width="1" height="10" fill={PAL.N} />
      <rect x="39" y="30" width="6" height="5" fill={PAL.r} />
      <rect x="44" y="28" width="1" height="3" fill={PAL.y} />
    </Building>
  );
}

export function KiranaBuilding(props) {
  return (
    <Building {...props} label="KIRANA">
      <rect x="5" y="17" width="38" height="7" fill={PAL.y} stroke={PAL.b} strokeWidth="1" />
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <rect key={i} x={5 + i * 6.4} y="24" width="3.2" height="5" fill={PAL.p} />
      ))}
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <rect key={`c${i}`} x={8.2 + i * 6.4} y="24" width="3.2" height="5" fill={PAL.c} />
      ))}
      <rect x="7" y="29" width="34" height="15" fill={PAL.c} stroke={PAL.b} strokeWidth="1" />
      <rect x="10" y="32" width="13" height="7" fill={PAL.B} />
      <rect x="27" y="32" width="10" height="12" fill={PAL.n} />
      <rect x="9" y="40" width="6" height="4" fill={PAL.N} />
      <rect x="10" y="39" width="2" height="2" fill={PAL.r} />
      <rect x="12" y="39" width="2" height="2" fill={PAL.o} />
      <rect x="16" y="40" width="6" height="4" fill={PAL.N} />
      <rect x="17" y="39" width="2" height="2" fill={PAL.g} />
      <rect x="19" y="39" width="2" height="2" fill={PAL.y} />
    </Building>
  );
}

export function BankBuilding(props) {
  return (
    <Building {...props} label="BANK">
      <SteppedRoof color={PAL.B} dark={PAL.b} top={4} base={14} />
      <rect x="6" y="16" width="36" height="8" fill={PAL.c} stroke={PAL.b} strokeWidth="1" />
      <rect x="6" y="24" width="36" height="17" fill={PAL.C} />
      {[9, 17, 27, 35].map((x) => (
        <rect key={x} x={x} y="25" width="4" height="16" fill={PAL.c} stroke={PAL.x} strokeWidth=".6" />
      ))}
      <rect x="21" y="30" width="6" height="11" fill={PAL.b} />
      <rect x="4" y="41" width="40" height="3" fill={PAL.x} />
      <rect x="24" y="9" width="1" height="3" fill={PAL.y} />
    </Building>
  );
}

export function WorkBuilding(props) {
  return (
    <Building {...props} label="WORK">
      <rect x="8" y="10" width="32" height="34" fill={PAL.t} stroke={PAL.b} strokeWidth="1" />
      <rect x="8" y="16" width="32" height="7" fill={PAL.c} stroke={PAL.b} strokeWidth="1" />
      {[11, 19, 27, 35].map((x) => <rect key={x} x={x} y="26" width="4" height="4" fill={PAL.y} />)}
      {[11, 27, 35].map((x) => <rect key={x} x={x} y="33" width="4" height="4" fill={PAL.B} />)}
      <rect x="19" y="34" width="8" height="10" fill={PAL.b} />
      <rect x="30" y="5" width="4" height="5" fill={PAL.X} />
      <rect x="31" y="2" width="3" height="2" fill={PAL.x} opacity=".7" />
    </Building>
  );
}

export function FriendBuilding(props) {
  return (
    <Building {...props}>
      <SteppedRoof color={PAL.o} dark={PAL.r} top={10} base={22} />
      <rect x="11" y="24" width="26" height="20" fill={PAL.y} stroke={PAL.b} strokeWidth="1" />
      <rect x="20" y="32" width="8" height="12" fill={PAL.v} />
      <rect x="14" y="27" width="5" height="5" fill={PAL.B} />
      <rect x="30" y="27" width="5" height="5" fill={PAL.B} />
      <rect x="40" y="10" width="5" height="6" fill={PAL.p} />
      <rect x="42" y="16" width="1" height="12" fill={PAL.k} />
      <rect x="3" y="14" width="5" height="6" fill={PAL.t} />
      <rect x="5" y="20" width="1" height="10" fill={PAL.k} />
    </Building>
  );
}

export function HospitalBuilding(props) {
  return (
    <Building {...props} label="CLINIC">
      <rect x="7" y="15" width="34" height="29" fill={PAL.c} stroke={PAL.b} strokeWidth="1" />
      <rect x="4" y="12" width="40" height="7" fill={PAL.p} stroke={PAL.b} strokeWidth="1" />
      <rect x="19" y="22" width="10" height="12" fill={PAL.r} />
      <rect x="22" y="24" width="4" height="8" fill={PAL.c} />
      <rect x="20" y="26" width="8" height="4" fill={PAL.c} />
      <rect x="10" y="23" width="6" height="6" fill={PAL.B} />
      <rect x="32" y="23" width="6" height="6" fill={PAL.B} />
      <rect x="21" y="37" width="6" height="7" fill={PAL.b} />
    </Building>
  );
}

export function UpiBuilding(props) {
  return (
    <Building {...props}>
      <rect x="14" y="4" width="20" height="40" fill={PAL.k} />
      <rect x="16" y="8" width="16" height="28" fill={PAL.t} />
      <rect x="18" y="11" width="12" height="4" fill={PAL.c} />
      <text x="24" y="14.3" textAnchor="middle" fontFamily="'Press Start 2P', monospace" fontSize="2.6" fill={PAL.k}>UPI</text>
      {[0, 1, 2].map((r) => [0, 1, 2].map((c) => (
        <rect key={`${r}${c}`} x={18 + c * 4.4} y={18 + r * 5} width="3" height="3" fill={PAL.c} />
      )))}
      <rect x="21" y="38" width="6" height="3" fill={PAL.x} />
    </Building>
  );
}

export const BUILDINGS = {
  home: HomeBuilding,
  kirana: KiranaBuilding,
  bank: BankBuilding,
  work: WorkBuilding,
  friend: FriendBuilding,
  park: FriendBuilding,
  hospital: HospitalBuilding,
  upi: UpiBuilding,
};

export function Billboard({ text = "SAVE ₹1/DAY", size = 120 }) {
  return (
    <svg viewBox="0 0 40 30" width={size} height={size * 0.75} shapeRendering="crispEdges" aria-hidden="true">
      <rect x="9" y="16" width="2" height="14" fill={PAL.N} />
      <rect x="29" y="16" width="2" height="14" fill={PAL.N} />
      <rect x="1" y="1" width="38" height="16" fill={PAL.c} stroke={PAL.b} strokeWidth="1.4" />
      <rect x="1" y="1" width="38" height="4" fill={PAL.p} />
      <text x="20" y="12.6" textAnchor="middle" fontFamily="'Press Start 2P', monospace" fontSize="3" fill={PAL.k}>{text}</text>
    </svg>
  );
}

export function ShopFront({ size = 110 }) {
  return <KiranaBuilding size={size} />;
}

// Simple pixel skyline layer for the map background.
export function Skyline() {
  const blocks = [
    [0, 30, 14], [14, 20, 10], [24, 36, 12], [36, 24, 16], [52, 40, 10], [62, 18, 14], [76, 32, 12],
    [88, 26, 18], [106, 42, 10], [116, 22, 14], [130, 34, 12], [142, 28, 16], [158, 38, 12], [170, 24, 14],
    [184, 36, 10], [194, 20, 16], [210, 30, 12], [222, 40, 14], [236, 26, 12], [248, 34, 16],
  ];
  return (
    <svg className="map-skyline" viewBox="0 0 264 60" preserveAspectRatio="none" shapeRendering="crispEdges" aria-hidden="true">
      {blocks.map(([x, h, w], i) => (
        <g key={x}>
          <rect x={x} y={60 - h} width={w} height={h} fill={i % 3 === 0 ? "#f58bb8" : i % 3 === 1 ? "#ff6fa5" : "#e77aac"} />
          {Array.from({ length: Math.floor(h / 8) }, (_, r) => (
            <rect key={r} x={x + 3} y={60 - h + 4 + r * 8} width={Math.max(2, w - 8)} height="2" fill="#ffd9e8" opacity=".75" />
          ))}
        </g>
      ))}
    </svg>
  );
}
