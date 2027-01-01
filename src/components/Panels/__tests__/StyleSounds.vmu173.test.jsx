import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import StyleSounds from '../StyleSounds';
import MixerStrip from '../../Audio/MixerStrip';
import styleSounds from '../../../data/styleSounds.json';
import { translations } from '../../../i18n/translations';

const VOLUMES = { kick: -3, snare: -3, hat: -3, bass: 0, piano: -3, guitar: -1.5, melody: -3 };

describe('« Sons du style » (VMU-173)', () => {
  it('is closed by default, one control', () => {
    render(<StyleSounds styleName="House" lang="fr" txt={translations.fr} />);
    expect(screen.getAllByRole('button')).toHaveLength(1);
    expect(screen.getByRole('button').getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText(styleSounds.House.mixing.fr)).toBeNull();
  });

  it('opens on the three lines of the style, with one word help, in the page language', () => {
    render(<StyleSounds styleName="House" lang="pt" txt={translations.pt} />);
    fireEvent.click(screen.getByRole('button', { name: new RegExp(translations.pt.styleSounds.button) }));
    for (const line of ['timbres', 'effects', 'mixing']) {
      expect(screen.getByText(styleSounds.House[line].pt)).toBeTruthy();
    }
    expect(document.querySelectorAll('[data-word-help="styleSounds"]')).toHaveLength(1);
  });

  it('renders nothing for an unknown style', () => {
    const { container } = render(<StyleSounds styleName="Nope" lang="fr" />);
    expect(container.innerHTML).toBe('');
  });
});

describe('« Équilibre du style » button (VMU-172)', () => {
  const strip = (props) => render(
    <MixerStrip instrumentVolumes={VOLUMES} handleInstrumentVolumeChange={() => {}} {...props} />,
  );

  it('is absent without a style balance (Dictionary)', () => {
    strip({});
    expect(screen.queryByTestId('style-balance')).toBeNull();
  });

  it('says its state and toggles, with a help that names ↶', () => {
    const toggle = vi.fn();
    strip({ styleBalance: { on: true, toggle }, styleMixTxt: translations.fr.styleMix });
    const button = screen.getByTestId('style-balance');
    expect(button.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(button);
    expect(toggle).toHaveBeenCalledTimes(1);
    expect(translations.fr.styleMix.help).toContain('↶');
  });
});
