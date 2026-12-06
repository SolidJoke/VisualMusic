import React from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import CompositionPanel from "../Intelligence/CompositionPanel";

/**
 * Fuzzing Test Suite for CompositionPanel (BUG-08/COMP-08 Investigation)
 * 
 * Ce fichier est destiné à être exécuté par Gemini Flash.
 * Il simule les interactions décrites par Gabriel pour déclencher le crash (changement d'options pendant la lecture).
 * Gemini Flash doit JUSTE lancer ces tests, capturer les logs de crash et les rapporter.
 */

// VMU-195-A: the four modes live in the folded "Go further" section; every
// fuzz scenario unfolds it first, then drives the modes exactly as before.
const unfoldAdvanced = () => fireEvent.click(screen.getByTestId("comp-advanced-toggle"));

describe("CompositionPanel Crash Fuzzer (Gemini Flash Task)", () => {
  const defaultProps = {
    activeTracks: {
      drums: [],
      melody: [],
      progression: ["I"],
      rhythm: [0]
    },
    setSuggestedBassTrack: vi.fn(),
    setCustomRhythm: vi.fn(),
    setCustomDrums: vi.fn(),
    currentStep: 3
  };

  it("should not crash when toggling Isorhythm Mode and changing the degree sequence during playback", () => {
    expect(() => {
      render(<CompositionPanel {...defaultProps} />);
      unfoldAdvanced();
      const isorhythmSwitch = screen.getByTestId("comp-mode-iso");
      fireEvent.click(isorhythmSwitch);
      
      // VMU-257: the melody is a row of degree pills (the text field is gone).
      fireEvent.change(screen.getByTestId("comp-target"), { target: { value: "Bass" } });
      fireEvent.click(screen.getByTestId("comp-iso-add"));
      fireEvent.click(screen.getAllByTestId("comp-iso-pick")[1]);
      fireEvent.click(screen.getAllByTestId("comp-iso-degree")[0]);
    }).not.toThrow();
  });

  it("should not crash when toggling Phasing Mode and modifying offset during playback", () => {
    expect(() => {
      const { container } = render(<CompositionPanel {...defaultProps} />);
      unfoldAdvanced();
      const phasingSwitch = screen.getByTestId("comp-mode-phasing");
      fireEvent.click(phasingSwitch);

      // Le slider d'offset est le 4ème slider dans le panneau en général
      const sliders = container.querySelectorAll("input[type='range']");
      if (sliders.length > 3) {
        fireEvent.change(sliders[3], { target: { value: "3" } });
      }
    }).not.toThrow();
  });

  it("should not crash when toggling Meshuggah Mode and changing metric boundary during playback", () => {
    expect(() => {
      const { container } = render(<CompositionPanel {...defaultProps} />);
      unfoldAdvanced();
      const meshuggahSwitch = screen.getByTestId("comp-mode-mesh");
      fireEvent.click(meshuggahSwitch);

      const sliders = container.querySelectorAll("input[type='range']");
      if (sliders.length > 3) {
        fireEvent.change(sliders[3], { target: { value: "11" } });
      }
    }).not.toThrow();
  });

  it("should not crash when toggling Polyrhythm Algebra, changing K and offset, and adding polygons during playback", () => {
    expect(() => {
      const { container } = render(<CompositionPanel {...defaultProps} />);
      unfoldAdvanced();
      const polySwitch = screen.getByTestId("comp-mode-poly");
      fireEvent.click(polySwitch);

      // Ajouter un nouveau polygone
      const addBtn = screen.getByTestId("comp-poly-add");
      fireEvent.click(addBtn);

      // Changer les valeurs des sliders (K et Offset)
      const sliders = container.querySelectorAll(".poly-slider");
      sliders.forEach(slider => {
        fireEvent.change(slider, { target: { value: "5" } });
      });
      
      // Changer le rythme de base pour tester le recalcul de balance
      const mainSliders = container.querySelectorAll(".retro-slider");
      fireEvent.change(mainSliders[0], { target: { value: "12" } }); // Subdivisions
    }).not.toThrow();
  });

  it("should not crash on rapid mode switching during active playback", () => {
    expect(() => {
      render(<CompositionPanel {...defaultProps} />);
      unfoldAdvanced();
      
      const isorhythmSwitch = screen.getByTestId("comp-mode-iso");
      const phasingSwitch = screen.getByTestId("comp-mode-phasing");
      const meshuggahSwitch = screen.getByTestId("comp-mode-mesh");
      const polySwitch = screen.getByTestId("comp-mode-poly");

      // Fuzzing: active/désactive rapidement les modes qui s'excluent mutuellement
      fireEvent.click(isorhythmSwitch);
      fireEvent.click(phasingSwitch);
      fireEvent.click(meshuggahSwitch);
      fireEvent.click(polySwitch);
      fireEvent.click(isorhythmSwitch);
    }).not.toThrow();
  });
  
  it("should not crash when changing preset while in a specific mode", () => {
    expect(() => {
      render(<CompositionPanel {...defaultProps} />);
      unfoldAdvanced();
      const polySwitch = screen.getByTestId("comp-mode-poly");
      fireEvent.click(polySwitch);

      // The "Essayer :" pill, not the old dropdown.
      fireEvent.click(screen.getByTestId("comp-preset-cinquillo"));
    }).not.toThrow();
  });
});
