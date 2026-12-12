// pages/Room2DPreview.tsx: the 2D penguin test in the prototype room (dev only, /room2d-preview).

import Room2DScene from '../components/Room2D/Room2DScene';

export default function Room2DPreview() {
  return (
    <div className="fixed inset-x-0 top-13 bottom-0 overflow-hidden">
      <Room2DScene />
    </div>
  );
}
