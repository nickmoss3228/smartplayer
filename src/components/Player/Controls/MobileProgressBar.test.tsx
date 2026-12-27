// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MobileProgressBar } from "./MobileProgressBar";
import type { SentenceProgress } from "../WaveformDisplay";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const markers = [0, 2, 6].map((time, i) => ({ time, label: String(i) }));
const onSeek = vi.fn();
const onMarkerClick = vi.fn();

let root: Root;
let container: HTMLDivElement;

const show = (sentences?: SentenceProgress) =>
  act(() => root.render(
    <MobileProgressBar
      getAudioTime={() => 3}
      durationSeconds={10}
      timeMarkers={markers}
      onSeek={onSeek}
      onMarkerClick={onMarkerClick}
      currentTime="0:03"
      duration="0:10"
      isLoading={false}
      sentences={sentences}
    />,
  ));
const bar = () => container.querySelector('[role="slider"]')!;
const press = (type: "pointerDown" | "pointerMove" | "pointerUp", clientX: number) =>
  act(() => void bar().dispatchEvent(new MouseEvent(type.toLowerCase(), { bubbles: true, clientX })));
const key = (name: string) =>
  act(() => void bar().dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: name })));

beforeEach(() => {
  container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
  onSeek.mockClear();
  onMarkerClick.mockClear();
  HTMLElement.prototype.setPointerCapture = vi.fn();
  // The rail is 100px wide: 10px to the second.
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 100, 16));
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
});

describe("MobileProgressBar", () => {
  it("plays the sentence under a tap from its start", () => {
    show();
    press("pointerDown", 45);
    press("pointerUp", 47);
    expect(onMarkerClick).toHaveBeenCalledExactlyOnceWith(2);
    expect(onSeek).not.toHaveBeenCalled();
  });

  it("moves through the audio on a drag, and does not jump when let go", () => {
    show();
    press("pointerDown", 20);
    press("pointerMove", 50);
    press("pointerUp", 50);
    expect(onSeek).toHaveBeenCalledExactlyOnceWith(0.5);
    expect(onMarkerClick).not.toHaveBeenCalled();
  });

  it("draws one piece per sentence, coloured by how often it was repeated", () => {
    show({ best: [3, 1, 0], missed: [2], last: null });
    const tones = [...container.querySelectorAll("[data-sentence-tone]")].map((e) => e.getAttribute("data-sentence-tone"));
    expect(tones).toEqual(["3", "1", "0"]);
    expect(container.querySelectorAll(".ring-signal")).toHaveLength(1);
  });

  it("goes to the next sentence from the keyboard, and stops at the first", () => {
    show();
    key("ArrowLeft");
    expect(onMarkerClick).not.toHaveBeenCalled();
    key("ArrowRight");
    expect(onMarkerClick).toHaveBeenCalledExactlyOnceWith(2);
  });
});
