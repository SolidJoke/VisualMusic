import React, { useState, useRef, useEffect, useId, useLayoutEffect } from 'react';
import { createPortal } from 'react-dom';
import './InfoTooltip.css';

const EDGE = 8; // px kept clear of the viewport's left / right edge

/**
 * InfoTooltip - A small '?' button that reveals a tooltip.
 *
 * VMU-151: it is a real <button aria-expanded>, so a tap (a phone has no hover),
 * a click and the Enter / Space keys all open it. It closes on Escape (the key
 * is this tooltip's own while it is open: neither a modal nor the phone drawer
 * hears it), on a press outside, and on a second press of the button. A mouse
 * pointer still opens it on hover (desktop), and closes it when it leaves; a
 * touch pointer never does (its "hover" would stay stuck after a tap).
 *
 * Uses a Portal to render at the document body level (`position: fixed`) to
 * prevent overflow clipping; the bubble is kept inside the viewport (shifted sideways, flipped
 * under the button when there is no room above it).
 */
const InfoTooltip = ({ text, label = 'Info' }) => {
  const [pinned, setPinned] = useState(false); // opened by a press / Enter
  const [hovered, setHovered] = useState(false); // opened by a mouse pointer
  const [coords, setCoords] = useState({ top: 0, left: 0 });
  const [fit, setFit] = useState({ shift: 0, below: false });
  const buttonRef = useRef(null);
  const popinRef = useRef(null);
  const id = useId();
  const open = pinned || hovered;

  const place = () => {
    if (!buttonRef.current) return;
    const rect = buttonRef.current.getBoundingClientRect();
    setCoords({
      top: rect.top - 10, // 10px above the icon
      bottom: rect.bottom + 10, // used when the bubble flips under it
      left: rect.left + rect.width / 2,
    });
  };

  // Keep the bubble on screen once it has a size.
  useLayoutEffect(() => {
    if (!open || !popinRef.current || !buttonRef.current) return;
    const popin = popinRef.current.getBoundingClientRect();
    const button = buttonRef.current.getBoundingClientRect();
    const vw = window.innerWidth;
    // The rect already includes the shift applied so far: work from the unshifted one.
    const left = popin.left - fit.shift;
    const right = popin.right - fit.shift;
    let shift = 0;
    if (left < EDGE) shift = EDGE - left;
    else if (right > vw - EDGE) shift = vw - EDGE - right;
    const below = button.top - popin.height - 10 < EDGE;
    setFit((prev) => (prev.shift !== shift || prev.below !== below ? { shift, below } : prev));
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `fit` is the value being computed
  }, [open, text, coords.left, coords.top]);

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (e) => {
      if (e.key !== 'Escape') return;
      // Capture on `document`: this runs before any bubble listener (the phone
      // drawer's Escape, a modal's), and stopping it keeps the key to the tooltip.
      e.stopPropagation();
      setPinned(false);
      setHovered(false);
      if (buttonRef.current) buttonRef.current.focus();
    };
    const onPress = (e) => {
      const target = e.target;
      if (buttonRef.current && buttonRef.current.contains(target)) return;
      setPinned(false);
      setHovered(false);
    };
    // The bubble is `position: fixed` (an absolute one past the right edge widens
    // the page on a phone and the browser zooms out): a scroll would leave it
    // behind its button, so a scroll closes it.
    const onScroll = () => {
      setPinned(false);
      setHovered(false);
    };
    document.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('pointerdown', onPress, true);
    document.addEventListener('mousedown', onPress, true);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      window.removeEventListener('scroll', onScroll, true);
      document.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('pointerdown', onPress, true);
      document.removeEventListener('mousedown', onPress, true);
    };
  }, [open]);

  const onToggle = () => {
    place();
    setPinned((p) => !p);
  };

  const mouseLike = (e) => e.pointerType !== 'touch' && e.pointerType !== 'pen';

  return (
    <span
      className="info-tooltip-container"
      onPointerEnter={(e) => {
        if (!mouseLike(e)) return;
        place();
        setHovered(true);
      }}
      onPointerLeave={(e) => {
        if (mouseLike(e)) setHovered(false);
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        className="info-tooltip-trigger"
        aria-expanded={open}
        aria-describedby={open ? id : undefined}
        aria-label={label}
        onClick={onToggle}
      >
        <span className="info-tooltip-icon" aria-hidden="true">?</span>
      </button>

      {open && createPortal(
        <div
          ref={popinRef}
          id={id}
          role="tooltip"
          className={`info-tooltip-popin${fit.below ? ' info-tooltip-popin--below' : ''}`}
          style={{
            position: 'fixed',
            top: `${fit.below ? coords.bottom : coords.top}px`,
            left: `${coords.left + fit.shift}px`,
            '--tip-arrow-shift': `${-fit.shift}px`,
            transform: fit.below ? 'translate(-50%, 0)' : 'translate(-50%, -100%)',
            margin: 0
          }}
        >
          {text}
        </div>,
        document.body
      )}
    </span>
  );
};

export default InfoTooltip;
