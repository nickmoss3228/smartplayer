import { useRef } from "react";
import type { RefObject } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import Character from "./Character";
import type { Mood } from "./Character";
import Ending from "./Endings";
import type { Shot } from "./Endings";
import { DressingRoom, Snow } from "./scenery";
import type { Cue } from "./story";
import type { ItemId, Who } from "./words";
import type { Outfit } from "./game";

const FOV = 26;

function Camera({ cardHeight, shot, ending }: { cardHeight: number; shot: RefObject<Shot>; ending: boolean }) {
  const { camera, size, scene } = useThree();
  const look = useRef(new THREE.Vector3(0, 1.4, 0));
  const first = useRef(true);
  useFrame((_, dt) => {
    const s = shot.current;
    const tan = Math.tan((FOV * Math.PI) / 360);
    const aspect = size.width / size.height;
    // The caption covers the top of the picture during play, the card its bottom after a round:
    // fit the character (feet at 0, hat at about 3.15) into what is left.
    const top = !cardHeight || ending ? (size.width >= 480 ? 184 : 152) / size.height : 0.05;
    const bottom = ending ? 0.12 : !cardHeight ? 0.05 + (size.width < size.height ? 26 / size.height : 0) : Math.min(0.6, (cardHeight + 40) / size.height);
    const h = (ending ? s.h : 3.15) / Math.max(0.3, 1 - top - bottom);
    const w = ending ? s.w : 2.7;
    const dist = Math.max(h / 2 / tan, w / 2 / (tan * aspect)) + 0.6;
    const real = 2 * tan * (dist - 0.6);
    // on a tall screen the width decides, and the spare height goes above and below
    const rest = ending ? bottom + 0.4 * (1 - h / real) : bottom;
    const x = ending ? s.x : 0;
    const y = (ending ? s.y : 0) + real * (0.5 - rest);
    const k = first.current ? 1 : 1 - Math.exp(-5 * Math.min(dt, 0.05));
    first.current = false;
    look.current.lerp(new THREE.Vector3(x, y, 0), k);
    camera.position.lerp(new THREE.Vector3(x, y + dist * 0.07, dist), k);
    camera.lookAt(look.current);
    // the haze starts behind the characters however far back a narrow screen puts the camera
    if (scene.fog instanceof THREE.Fog) {
      scene.fog.near = camera.position.z + 4;
      scene.fog.far = camera.position.z + 34;
    }
  });
  return null;
}

/** A slow graphics card gets a coarser picture instead of a jerky one. */
function Lighter() {
  const setDpr = useThree((s) => s.setDpr);
  const seen = useRef({ frames: 0, time: 0, level: 0 });
  useFrame((_, dt) => {
    const s = seen.current;
    if (dt > 0.2 || s.level === 2) return; // a hidden tab waking up is not a slow card
    s.frames++;
    s.time += dt;
    if (s.time < 2) return;
    if (s.frames / s.time < 45) setDpr(Math.min(window.devicePixelRatio, [1.25, 1][s.level++]));
    s.frames = s.time = 0;
  });
  return null;
}

const LIGHT = {
  indoors: { fog: "#8fb9b3", sky: "#fff3e2", ground: "#c9b39a", ambient: 1.65, sun: "#fff0d6", power: 2.0 },
  day: { fog: "#c5dbf0", sky: "#e8f1ff", ground: "#b9c6e6", ambient: 1.75, sun: "#fff3df", power: 2.1 },
  night: { fog: "#24346b", sky: "#a9bcf5", ground: "#5568a8", ambient: 1.25, sun: "#dfe8ff", power: 1.6 },
};

interface Props {
  who: Who;
  /** Which showing of the ending this is; 0 while dressing. */
  ending: number;
  /** Height of the card shown after a round, in pixels; 0 while playing. */
  cardHeight: number;
  outfit: Outfit;
  mood: Mood | null;
  yaw: RefObject<number>;
  onTap: (item: ItemId | null) => void;
  onCue: (cue: Cue) => void;
  onEnd: () => void;
}

export default function Stage({ who, ending, cardHeight, outfit, mood, yaw, onTap, onCue, onEnd }: Props) {
  const drag = useRef<number | null>(null);
  const shot = useRef<Shot>({ x: 0, y: 0, z: 0, w: 3.4, h: 3.6 });
  const light = LIGHT[!ending || who === "elf" ? "indoors" : who === "santa" ? "night" : "day"];
  return (
    <div
      className="stage"
      onPointerDown={(e) => { drag.current = e.clientX; }}
      onPointerMove={(e) => {
        if (drag.current === null || !e.buttons) return;
        yaw.current += (e.clientX - drag.current) * 0.011;
        drag.current = e.clientX;
      }}
      onPointerUp={() => { drag.current = null; }}
      onPointerLeave={() => { drag.current = null; }}
    >
      <Canvas flat shadows dpr={[1, 1.75]} camera={{ fov: FOV, near: 0.5, far: 140 }} gl={{ alpha: true, antialias: true }}>
        <fog key={light.fog} attach="fog" args={[light.fog, 14, 38]} />
        <hemisphereLight args={[light.sky, light.ground, light.ambient]} />
        <directionalLight
          position={[3.5, 6, 6]}
          intensity={light.power}
          color={light.sun}
          castShadow
          shadow-mapSize={[1024, 1024]}
          shadow-camera-left={-4.2}
          shadow-camera-right={4.2}
          shadow-camera-top={4}
          shadow-camera-bottom={-3}
          shadow-camera-far={18}
          shadow-normalBias={0.03}
          shadow-radius={5}
        />
        <Camera key={ending} cardHeight={cardHeight} shot={shot} ending={ending > 0} />
        <Lighter />
        {ending ? (
          <>
            <Ending key={ending} who={who} outfit={outfit} shot={shot} onCue={onCue} onEnd={onEnd} />
            {who !== "elf" && <Snow />}
          </>
        ) : (
          <>
            <DressingRoom />
            <Character key={who} who={who} outfit={outfit} mood={mood} yaw={yaw} onTap={onTap} />
          </>
        )}
      </Canvas>
    </div>
  );
}
