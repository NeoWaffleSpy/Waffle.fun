import { useMemo } from 'react';
import { type PlanetSize, SIZES } from '../game/config';
import { minerWorld } from '../game/game';
import type { SaveGame } from '../game/save';
import { useMinerStore } from '../store';

interface Props {
  save: SaveGame | null | undefined;
  onNew: () => void;
  onContinue: () => void;
}

export function Title({ save, onNew, onContinue }: Props) {
  const { newGame, setNewGame } = useMinerStore();
  const preview = useMemo(() => minerWorld(newGame.seed), [newGame.seed]);
  const saved = useMemo(() => (save ? minerWorld(save.seed) : null), [save]);

  return (
    <div className="pe-overlay">
      <div className="pe-card pe-title">
        <h1>Planet Eater</h1>
        <p className="pe-lede">
          Land on a world. Mine it. Sell it. Upgrade. Repeat until there&apos;s nothing left.
        </p>

        {save && saved && (
          <section className="pe-continue">
            <div>
              <strong>{saved.name}</strong> · {SIZES[save.size].label.toLowerCase()}{' '}
              {saved.archetype.toLowerCase()}
              <br />
              <small>
                {(
                  (save.removedVolume / ((4 / 3) * Math.PI * SIZES[save.size].radius ** 3)) *
                  100
                ).toFixed(4)}
                % eaten · ${Math.floor(save.economy.credits)}
              </small>
            </div>
            <button type="button" className="btn" onClick={onContinue} autoFocus>
              Continue
            </button>
          </section>
        )}

        <section>
          <h2>New planet</h2>
          <div className="pe-sizes" role="radiogroup" aria-label="Planet size">
            {(Object.keys(SIZES) as PlanetSize[]).map((k) => (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={newGame.size === k}
                className="pe-size"
                onClick={() => {
                  setNewGame({ size: k });
                }}
              >
                <strong>{SIZES[k].label}</strong>
                <small>{SIZES[k].blurb}</small>
              </button>
            ))}
            <div className="pe-size pe-size--soon" aria-disabled="true">
              <strong>Very large</strong>
              <small>coming later</small>
            </div>
          </div>

          <div className="pe-seed">
            <label>
              Seed
              <input
                type="number"
                min={0}
                max={999999}
                value={newGame.seed}
                onChange={(e) => {
                  setNewGame({ seed: Math.max(0, Math.min(999999, Number(e.target.value) || 0)) });
                }}
              />
            </label>
            <button
              type="button"
              className="btn btn--ghost"
              onClick={() => {
                setNewGame({ seed: Math.floor(Math.random() * 1_000_000) });
              }}
            >
              Reroll
            </button>
          </div>
          <p className="pe-meta">
            <strong>{preview.name}</strong> · {preview.archetype} ·{' '}
            <a href={`#/planet?seed=${String(newGame.seed)}`}>preview in Planet Forge</a>
          </p>
          <button type="button" className="btn pe-start" onClick={onNew} autoFocus={!save}>
            Fly to {preview.name}
          </button>
          {save && <p className="pe-note">Starting a new planet replaces your current save.</p>}
        </section>

        <p className="pe-note">Best with keyboard &amp; mouse. Saves stay on this device.</p>
      </div>
    </div>
  );
}
