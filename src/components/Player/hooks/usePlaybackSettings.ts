import { useState } from "react";
import { getPrefs } from "../../../modules/settings/preferences";

// Repeat count + controlled-mode toggle — shared between useSegmentEngine and usePlayerControls.
export const usePlaybackSettings = () => {
  // Starts from the device's saved default (Settings); changing it here does not write back.
  const [repeatCount, setRepeatCount] = useState<number>(() => getPrefs().repeatCount);
  const [isControlledMode, setIsControlledMode] = useState(false);

  return { repeatCount, setRepeatCount, isControlledMode, setIsControlledMode };
};
