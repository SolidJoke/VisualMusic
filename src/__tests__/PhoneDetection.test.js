// VMU-031 lot 4 — what counts as a phone (src/layout.js): a width of 767 px or
// less, OR a short landscape viewport (landscape and at most 500 px high). The
// size of the window decides, never the user agent. The queries are evaluated
// here by a stand-in matchMedia that knows the two of layout.js.
import { describe, it, expect, afterEach } from "vitest";
import {
  PHONE_QUERY,
  PHONE_LANDSCAPE_QUERY,
  PHONE_LANDSCAPE_MAX_HEIGHT,
  isPhoneViewport,
  isPhoneLandscape,
  canOfferFullscreen,
} from "../layout";

const original = window.matchMedia;
afterEach(() => {
  window.matchMedia = original;
});

function viewport(width, height, coarse = true) {
  window.matchMedia = (query) => ({
    matches:
      query === PHONE_QUERY
        ? width <= 767
        : query === PHONE_LANDSCAPE_QUERY
          ? width > height && height <= PHONE_LANDSCAPE_MAX_HEIGHT && coarse
          : false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  });
}

describe("the phone predicate", () => {
  it.each([
    ["390 x 844 (a phone upright)", 390, 844, true, false],
    ["844 x 390 (a phone held sideways)", 844, 390, true, true],
    ["932 x 430 (a large phone held sideways)", 932, 430, true, true],
    ["767 x 1024 (the widest phone width)", 767, 1024, true, false],
    ["1024 x 768 (a tablet held sideways)", 1024, 768, false, false],
    ["1280 x 800 (a laptop)", 1280, 800, false, false],
    ["768 x 1024 (a tablet upright)", 768, 1024, false, false],
  ])("%s", (_label, w, h, phone, sideways) => {
    viewport(w, h);
    expect(isPhoneViewport()).toBe(phone);
    expect(isPhoneLandscape()).toBe(sideways);
  });

  it.each([
    ["844 x 390 with a touch screen", 844, 390, true, true],
    ["844 x 390 with a mouse (a short desktop window)", 844, 390, false, false],
    ["1280 x 480 with a mouse", 1280, 480, false, false],
    ["1920 x 480 with a mouse (devtools docked below)", 1920, 480, false, false],
  ])("%s", (_label, w, h, coarse, phone) => {
    viewport(w, h, coarse);
    expect(isPhoneViewport()).toBe(phone);
    expect(isPhoneLandscape()).toBe(phone);
  });

  it("names why 500: phones sideways are 360-430 px high, the smallest tablets are >= 600", () => {
    expect(PHONE_LANDSCAPE_MAX_HEIGHT).toBe(500);
    expect(PHONE_LANDSCAPE_QUERY).toBe("(orientation: landscape) and (max-height: 500px) and (pointer: coarse)");
  });

  it("is not a phone without matchMedia", () => {
    window.matchMedia = undefined;
    expect(isPhoneViewport()).toBe(false);
  });
});

describe("the « Plein écran » rule", () => {
  const withApi = { documentElement: { requestFullscreen() {} } };
  const withoutApi = { documentElement: {} };
  const ANDROID = { userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/130.0 Mobile Safari/537.36", maxTouchPoints: 5 };
  const IPHONE = { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) Version/17.5 Mobile/15E148 Safari/604.1", maxTouchPoints: 5 };
  const IPAD_AS_MAC = { userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/17.5 Safari/605.1.15", maxTouchPoints: 5 };

  it("is offered on the phone layout, with the API, off iOS", () => {
    expect(canOfferFullscreen({ phone: true, doc: withApi, nav: ANDROID })).toBe(true);
  });
  it("is absent without the API", () => {
    expect(canOfferFullscreen({ phone: true, doc: withoutApi, nav: ANDROID })).toBe(false);
  });
  it("is absent off the phone layout", () => {
    expect(canOfferFullscreen({ phone: false, doc: withApi, nav: ANDROID })).toBe(false);
  });
  it("is absent on an iPhone and on an iPad that passes for a Mac", () => {
    expect(canOfferFullscreen({ phone: true, doc: withApi, nav: IPHONE })).toBe(false);
    expect(canOfferFullscreen({ phone: true, doc: withApi, nav: IPAD_AS_MAC })).toBe(false);
  });
  it("a desktop browser (a Mac without touch) is not iOS", () => {
    expect(canOfferFullscreen({ phone: true, doc: withApi, nav: { ...IPAD_AS_MAC, maxTouchPoints: 0 } })).toBe(true);
  });
});
