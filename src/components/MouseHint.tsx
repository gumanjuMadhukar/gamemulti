import { useEffect, useState } from 'react';
import { menuIsOpen } from '../utils/mouseLook';

/** Says how to hand the mouse to the game, for as long as it is still a pointer */
export function MouseHint() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (!window.matchMedia('(pointer: fine)').matches) return;
    const look = () => setShow(!document.pointerLockElement && !menuIsOpen());
    const t = window.setInterval(look, 400);
    document.addEventListener('pointerlockchange', look);
    return () => { window.clearInterval(t); document.removeEventListener('pointerlockchange', look); };
  }, []);
  return show ? <div className="mouse-hint">Click or press <kbd>W</kbd> to steer with the mouse. <kbd>Esc</kbd> frees it.</div> : null;
}
