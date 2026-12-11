import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef } from "react";
import "./PhoneDrawer.css";

/**
 * C-109 (phone, lot 1) — A′'s bottom sheet.
 *
 * The phone has ONE instrument on the stage; the rest of A′ (the centre
 * column) lives here, in a fixed sheet rising from the bottom. Three heights:
 *
 *   folded  150px (--phone-drawer-folded) — the transport block at the top
 *   half    55dvh
 *   full    92dvh
 *
 * The handle is the only cycle control in this lot (no drag gesture): a real
 * 44 x 22 button, folded -> half -> full, and full -> half. Escape and the
 * browser's Back button go DOWN one step. Every rise pushes one history entry
 * (`history.pushState`), every fall pops it, so Back never leaves the app while
 * the sheet is open; at folded there is no entry left and Back behaves
 * normally. A press on the stage folds the sheet outright (the parent calls
 * `fold()` through the ref): from full that pops the two entries it pushed.
 * `expand(height)` rises to a height the same way (VMU-031 lot 3: the header's
 * "Aide et réglages" opens the sheet at full).
 *
 * The height is owned by the parent, which remembers it per mode (Studio /
 * Dictionary) in React state; this component only reports the change and
 * keeps the history stack in step.
 *
 * VMU-262 lot 2: `views` ({ label, value, items: [{ id, label }], onSelect })
 * adds a row of views to the sheet's head — the content stays the parent's (one
 * DOM, every view mounted, the other ones `hidden`), this component only draws
 * the buttons and keeps one scroll position per view. On the phone the buttons
 * flank the grip in ONE 44px row (the folded sheet keeps its 150px and its first
 * line); in the column (tablet, phone held sideways) the row is the column's top.
 */

const DRAWER_HEIGHTS = ["folded", "half", "full"];

/** The current history state as a plain object (a number/null state is possible). */
function historyState() {
  const state = typeof window !== "undefined" ? window.history.state : null;
  return state && typeof state === "object" ? state : {};
}

/**
 * How many entries this sheet has pushed to reach `height` — the heights always
 * rise one step at a time (folded -> half -> full), so the level is the depth.
 */
function depthOf(height) {
  return height === "full" ? 2 : height === "half" ? 1 : 0;
}

const PhoneDrawer = forwardRef(function PhoneDrawer(
  { height, onHeightChange, label, handleLabel, column = false, views = null, children },
  ref
) {
  // Read by the listeners below. commit() writes it at once; the effect keeps
  // it in step when the parent changes the height for another reason (a mode
  // switch, which brings that mode's remembered height back).
  const heightRef = useRef(height);
  // VMU-262 lot 2: one scroll position per view, so a view comes back where it was left.
  const bodyRef = useRef(null);
  const scrollOf = useRef({});
  const viewValue = views ? views.value : null;
  useLayoutEffect(() => {
    if (bodyRef.current) bodyRef.current.scrollTop = scrollOf.current[viewValue] || 0;
  }, [viewValue]);
  const selectView = (id) => {
    if (bodyRef.current) scrollOf.current[viewValue] = bodyRef.current.scrollTop;
    views.onSelect(id);
  };
  // How many entries this sheet has pushed. The parent remembers a height per
  // mode, so a mode switch can bring half/full back with no entry behind it —
  // the reconciliation effect below pushes what is missing (and drops what is
  // left over when a folded memory comes back). Without it, a remembered half
  // would make Back leave the app.
  const depthRef = useRef(0);
  useEffect(() => {
    heightRef.current = height;
  }, [height]);

  useEffect(() => {
    const needed = depthOf(height);
    if (depthRef.current === needed) return;
    if (depthRef.current > needed) {
      const excess = depthRef.current - needed;
      depthRef.current = needed;
      window.history.go(-excess);
      return;
    }
    // Rise one level at a time, exactly as the handle does.
    for (let level = depthRef.current; level < needed; level += 1) {
      const next = level === 0 ? "half" : "full";
      window.history.pushState({ ...historyState(), phoneDrawerHeight: next }, "");
      depthRef.current = level + 1;
    }
  }, [height]);

  const commit = useCallback(
    (next) => {
      heightRef.current = next;
      onHeightChange(next);
    },
    [onHeightChange]
  );

  const rise = useCallback(() => {
    const current = heightRef.current;
    const next = current === "folded" ? "half" : "full";
    if (next === current) return;
    window.history.pushState({ ...historyState(), phoneDrawerHeight: next }, "");
    depthRef.current = depthOf(next);
    commit(next);
  }, [commit]);

  const stepDown = useCallback(() => {
    const current = heightRef.current;
    if (current === "folded") return;
    const next = current === "full" ? "half" : "folded";
    const hadEntry = depthRef.current > 0;
    depthRef.current = depthOf(next);
    // The sheet moves at once; the entry pops behind it and the popstate
    // listener lands on the same height.
    commit(next);
    if (hadEntry) window.history.back();
  }, [commit]);

  const fold = useCallback(() => {
    if (heightRef.current === "folded") return;
    // Full was reached through half: two entries to pop. Half: one.
    const depth = depthRef.current;
    depthRef.current = 0;
    commit("folded");
    if (depth > 0) window.history.go(-depth);
  }, [commit]);

  // Rise to `target` one step at a time (each step is one history entry, as the
  // handle does it). Never lowers the sheet.
  const expand = useCallback(
    (target) => {
      const goal = DRAWER_HEIGHTS.indexOf(target);
      while (goal > DRAWER_HEIGHTS.indexOf(heightRef.current)) rise();
    },
    [rise]
  );

  useImperativeHandle(ref, () => ({ fold, expand }), [fold, expand]);

  const onHandleClick = useCallback(() => {
    if (heightRef.current === "full") stepDown();
    else rise();
  }, [rise, stepDown]);

  // Escape goes down one step — unless the key is meant for something on top
  // (a typed tempo, an open list, a real window), which owns Escape itself.
  useEffect(() => {
    if (height === "folded") return undefined;
    const onKeyDown = (e) => {
      if (e.key !== "Escape") return;
      const target = e.target;
      const typing =
        "textarea, select, [contenteditable='true'], input[type='number'], input[type='text'], input:not([type])";
      if (target && typeof target.closest === "function" && target.closest(typing)) return;
      if (document.querySelector(".custom-select-container.is-open")) return;
      // A window or a menu on top owns Escape first.
      if (document.querySelector(".modal-container, .help-modal-overlay, .theory-modal-content, .proto-a__help-panel")) return;
      stepDown();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [height, stepDown]);

  // The browser's Back button (and every history.popState of our own falls).
  // The entry we pushed names the sheet's height; the app's original entry has
  // no such name and means folded.
  useEffect(() => {
    const onPopState = (e) => {
      const named = e.state && e.state.phoneDrawerHeight;
      const next = DRAWER_HEIGHTS.includes(named) ? named : "folded";
      depthRef.current = depthOf(next);
      commit(next);
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [commit]);

  return (
    <section
      className="phone-drawer"
      data-s1="phone-drawer"
      data-drawer-height={height}
      data-drawer-column={column ? "always-open" : undefined}
      role="region"
      aria-label={label}
    >
      <div className={`phone-drawer__head${views ? " phone-drawer__head--views" : ""}`}>
        {views && (
          <div className="phone-drawer__views" role="group" aria-label={views.label}>
            {views.items.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`phone-drawer__view${views.value === item.id ? " is-active" : ""}`}
                aria-pressed={views.value === item.id}
                data-view-tab={item.id}
                data-fn={`nav.tiroir-vue-${item.id}`}
                onClick={() => selectView(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
        )}
        <button
          type="button"
          className="phone-drawer__handle"
          aria-label={handleLabel}
          aria-expanded={height !== "folded"}
          data-fn="nav.tiroir-poignee"
          onClick={onHandleClick}
        >
          <span className="phone-drawer__grip" aria-hidden="true" />
        </button>
      </div>
      <div className="phone-drawer__body" ref={bodyRef}>{children}</div>
    </section>
  );
});

export default PhoneDrawer;
