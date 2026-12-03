// VMU-151 — InfoTooltip is a real <button aria-expanded>: a tap, a click and
// Enter / Space open it (a phone has no hover); Escape and a press outside
// close it; a mouse pointer still opens it on hover. Escape belongs to the
// open tooltip first (a modal / the phone drawer listening below it do not
// hear it).
import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import InfoTooltip from "../InfoTooltip";

afterEach(cleanup);

const trigger = () => screen.getByRole("button");
const bubble = () => document.querySelector(".info-tooltip-popin");

describe("InfoTooltip (VMU-151)", () => {
  it("is a button, closed at first, with aria-expanded", () => {
    render(<InfoTooltip text="What it does" />);
    expect(trigger().tagName).toBe("BUTTON");
    expect(trigger().getAttribute("type")).toBe("button");
    expect(trigger().getAttribute("aria-expanded")).toBe("false");
    expect(bubble()).toBeNull();
  });

  it("opens on click, names the bubble for assistive tech, and closes on a second click", () => {
    render(<InfoTooltip text="What it does" />);
    fireEvent.click(trigger());
    expect(trigger().getAttribute("aria-expanded")).toBe("true");
    expect(bubble().textContent).toBe("What it does");
    expect(bubble().getAttribute("role")).toBe("tooltip");
    expect(trigger().getAttribute("aria-describedby")).toBe(bubble().id);
    fireEvent.click(trigger());
    expect(trigger().getAttribute("aria-expanded")).toBe("false");
    expect(bubble()).toBeNull();
  });

  it("opens on Enter and on Space from the keyboard", async () => {
    const user = userEvent.setup();
    render(<InfoTooltip text="What it does" />);
    await user.tab();
    expect(document.activeElement).toBe(trigger());
    await user.keyboard("{Enter}");
    expect(bubble()).not.toBeNull();
    await user.keyboard("{Enter}");
    expect(bubble()).toBeNull();
    await user.keyboard(" ");
    expect(bubble()).not.toBeNull();
  });

  it("a tap (a touch pointer) opens it and a second tap closes it: no hover is left stuck", () => {
    render(<InfoTooltip text="What it does" />);
    fireEvent.pointerEnter(trigger(), { pointerType: "touch" });
    expect(bubble()).toBeNull(); // a touch pointer's "hover" opens nothing
    fireEvent.click(trigger());
    expect(bubble()).not.toBeNull();
    fireEvent.click(trigger());
    expect(bubble()).toBeNull();
  });

  it("closes on Escape, gives the focus back to its button, and keeps the key from the listeners below", async () => {
    const user = userEvent.setup();
    const below = vi.fn();
    document.addEventListener("keydown", below);
    render(<InfoTooltip text="What it does" />);
    await user.tab();
    await user.keyboard("{Enter}");
    expect(bubble()).not.toBeNull();
    below.mockClear();
    await user.keyboard("{Escape}");
    expect(bubble()).toBeNull();
    expect(trigger().getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(trigger());
    expect(below).not.toHaveBeenCalled();
    document.removeEventListener("keydown", below);
  });

  it("closes on a press outside, not on a press inside the button", () => {
    render(
      <div>
        <InfoTooltip text="What it does" />
        <p data-testid="elsewhere">elsewhere</p>
      </div>
    );
    fireEvent.click(trigger());
    expect(bubble()).not.toBeNull();
    fireEvent.mouseDown(screen.getByTestId("elsewhere"));
    expect(bubble()).toBeNull();
    fireEvent.click(trigger());
    fireEvent.pointerDown(screen.getByTestId("elsewhere"));
    expect(bubble()).toBeNull();
  });

  it("a mouse pointer still opens it on hover and closes it when it leaves (desktop)", async () => {
    const user = userEvent.setup();
    render(<InfoTooltip text="What it does" />);
    await user.hover(trigger());
    expect(bubble()).not.toBeNull();
    await user.unhover(trigger());
    expect(bubble()).toBeNull();
  });

  it("a tooltip opened by a press stays open when the mouse leaves", async () => {
    const user = userEvent.setup();
    render(<InfoTooltip text="What it does" />);
    await user.click(trigger());
    await user.unhover(trigger());
    expect(bubble()).not.toBeNull();
  });
});
