// VMU-256 — the full-screen invitation: shown only where the Fullscreen API
// exists, off iOS, not already in full screen and not silenced; « Plein écran »
// asks for full screen from the click itself; Escape and « Plus tard » hide it;
// « Ne plus proposer » writes the one localStorage key.
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import FullscreenInvite from "../FullscreenInvite";
import { FULLSCREEN_INVITE_KEY } from "../../fullscreen";
import { translations } from "../../i18n/translations";

const T = translations.fr.protoA;
const UA_DESKTOP = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Firefox/130.0";

function setPlatform({ api = true, ua = UA_DESKTOP, touch = 0, fullscreen = false, request } = {}) {
  const el = document.documentElement;
  if (api) el.requestFullscreen = request || vi.fn(() => Promise.resolve());
  else delete el.requestFullscreen;
  Object.defineProperty(navigator, "userAgent", { value: ua, configurable: true });
  Object.defineProperty(navigator, "maxTouchPoints", { value: touch, configurable: true });
  Object.defineProperty(document, "fullscreenElement", { value: fullscreen ? el : null, configurable: true });
}

beforeEach(() => setPlatform());
afterEach(() => {
  vi.useRealTimers();
  delete document.documentElement.requestFullscreen;
  delete document.fullscreenElement;
  delete navigator.userAgent;
  delete navigator.maxTouchPoints;
});

describe("when the invitation is shown", () => {
  it("shows on a desktop with the API, not in full screen, not silenced", () => {
    render(<FullscreenInvite T={T} />);
    expect(screen.getByText("Passer en plein écran ?")).toBeTruthy();
    expect(screen.getByText("VisualMusic est plus confortable en plein écran.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Plein écran" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Plus tard" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Ne plus proposer" })).toBeTruthy();
  });

  it("is absent without the Fullscreen API", () => {
    setPlatform({ api: false });
    const { container } = render(<FullscreenInvite T={T} />);
    expect(container.firstChild).toBeNull();
  });

  it.each([
    ["an iPhone", "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari", 5],
    ["an iPad", "Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) Safari", 5],
    ["an iPad posing as a Mac", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari", 5],
  ])("is absent on %s", (_n, ua, touch) => {
    setPlatform({ ua, touch });
    const { container } = render(<FullscreenInvite T={T} />);
    expect(container.firstChild).toBeNull();
  });

  it("is shown on a real Mac (no touch points)", () => {
    setPlatform({ ua: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari", touch: 0 });
    render(<FullscreenInvite T={T} />);
    expect(screen.getByRole("button", { name: "Plein écran" })).toBeTruthy();
  });

  it("is absent when the page is already in full screen", () => {
    setPlatform({ fullscreen: true });
    const { container } = render(<FullscreenInvite T={T} />);
    expect(container.firstChild).toBeNull();
  });

  it("is absent once « Ne plus proposer » is stored", () => {
    window.localStorage.setItem(FULLSCREEN_INVITE_KEY, "never");
    const { container } = render(<FullscreenInvite T={T} />);
    expect(container.firstChild).toBeNull();
  });

  it("falls back to French for a language that lacks the strings", () => {
    render(<FullscreenInvite T={{ fullscreen: "Ecrã inteiro" }} />);
    expect(screen.getByText("Passer en plein écran ?")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Ecrã inteiro" })).toBeTruthy();
  });
});

describe("what the buttons do", () => {
  it("« Plein écran » calls requestFullscreen from the click, then hides the card", async () => {
    const request = vi.fn(() => Promise.resolve());
    setPlatform({ request });
    const { container } = render(<FullscreenInvite T={T} />);
    expect(request).not.toHaveBeenCalled();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Plein écran" })); });
    expect(request).toHaveBeenCalledTimes(1);
    expect(container.firstChild).toBeNull();
  });

  it("a refused request hides the card and does nothing else", async () => {
    const request = vi.fn(() => Promise.reject(new Error("denied")));
    setPlatform({ request });
    const { container } = render(<FullscreenInvite T={T} />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Plein écran" })); });
    expect(request).toHaveBeenCalledTimes(1);
    expect(container.firstChild).toBeNull();
    expect(window.localStorage.getItem(FULLSCREEN_INVITE_KEY)).toBeNull();
  });

  it("« Plus tard » hides it for this visit only", () => {
    const { container, unmount } = render(<FullscreenInvite T={T} />);
    fireEvent.click(screen.getByRole("button", { name: "Plus tard" }));
    expect(container.firstChild).toBeNull();
    expect(window.localStorage.getItem(FULLSCREEN_INVITE_KEY)).toBeNull();
    unmount();
    render(<FullscreenInvite T={T} />); // next visit
    expect(screen.getByRole("button", { name: "Plus tard" })).toBeTruthy();
  });

  it("« Ne plus proposer » stores the one key and hides it for good", () => {
    const { container, unmount } = render(<FullscreenInvite T={T} />);
    fireEvent.click(screen.getByRole("button", { name: "Ne plus proposer" }));
    expect(window.localStorage.getItem(FULLSCREEN_INVITE_KEY)).toBe("never");
    expect(container.firstChild).toBeNull();
    unmount();
    const again = render(<FullscreenInvite T={T} />);
    expect(again.container.firstChild).toBeNull();
  });

  it("Escape is « Plus tard »", () => {
    const { container } = render(<FullscreenInvite T={T} />);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(container.firstChild).toBeNull();
    expect(window.localStorage.getItem(FULLSCREEN_INVITE_KEY)).toBeNull();
  });

  it("folds away by itself after ten seconds without interaction", () => {
    vi.useFakeTimers();
    const { container } = render(<FullscreenInvite T={T} />);
    act(() => { vi.advanceTimersByTime(9000); });
    expect(container.firstChild).not.toBeNull();
    act(() => { vi.advanceTimersByTime(1500); });
    expect(container.firstChild).toBeNull();
  });

  it("retires itself when the page enters full screen another way", () => {
    const { container } = render(<FullscreenInvite T={T} />);
    act(() => {
      Object.defineProperty(document, "fullscreenElement", { value: document.documentElement, configurable: true });
      document.dispatchEvent(new Event("fullscreenchange"));
    });
    expect(container.firstChild).toBeNull();
  });
});
