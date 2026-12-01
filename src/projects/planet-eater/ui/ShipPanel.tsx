import { SIZES } from '../game/config';
import {
  buyUpgrade,
  cargoValue,
  nextUpgrade,
  sellAll,
  toolDepth,
  UPGRADE_ORDER,
  UPGRADES,
} from '../game/economy';
import type { Game } from '../game/game';
import { MATERIAL_ORDER, MATERIALS } from '../game/materials';
import { useMinerStore } from '../store';

interface Props {
  game: Game;
  onBeamDown: () => void;
  onSaveQuit: () => void;
  onSold: () => void;
  onBought: () => void;
  onToggleMute: () => void;
}

const fmt = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 });

export function ShipPanel({ game, onBeamDown, onSaveQuit, onSold, onBought, onToggleMute }: Props) {
  // Re-render when the economy changes.
  useMinerStore((s) => s.version);
  const landingPicked = useMinerStore((s) => s.landingPicked);
  const muted = useMinerStore((s) => s.muted);
  const e = game.economy;
  const R = game.terrain.radius;
  const cargo = cargoValue(e);
  const held = MATERIAL_ORDER.filter((id) => (e.cargo[id] ?? 0) > 0.0005);

  return (
    <aside className="pe-ship" aria-label="Ship">
      <header>
        <p className="pe-kicker">Mining barge · in orbit</p>
        <h1>{game.world.name}</h1>
        <p className="pe-meta">
          {SIZES[game.size].label} {game.world.archetype.toLowerCase()} ·{' '}
          <strong>{(game.eaten * 100).toFixed(5)}%</strong> eaten
        </p>
      </header>

      <section className="pe-credits">
        <span>Credits</span>
        <strong>${fmt(Math.floor(e.credits))}</strong>
      </section>

      <section>
        <h2>Cargo hold</h2>
        {held.length === 0 ? (
          <p className="pe-empty">Empty. Go dig something up.</p>
        ) : (
          <table className="pe-table">
            <tbody>
              {held.map((id) => (
                <tr key={id}>
                  <th scope="row">
                    <span className="pe-swatch" style={{ background: MATERIALS[id].color }} />
                    {MATERIALS[id].name}
                  </th>
                  <td>{fmt(e.cargo[id] ?? 0)} m³</td>
                  <td>${fmt((e.cargo[id] ?? 0) * MATERIALS[id].value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <button
          type="button"
          className="btn"
          disabled={cargo <= 0}
          onClick={() => {
            sellAll(e);
            onSold();
          }}
        >
          Sell all · ${fmt(cargo)}
        </button>
      </section>

      <section>
        <h2>Workshop</h2>
        <ul className="pe-shop">
          {UPGRADE_ORDER.map((id) => {
            const level = e.upgrades[id];
            const next = nextUpgrade(e, id);
            const current = UPGRADES[id].levels[level];
            return (
              <li key={id}>
                <div>
                  <strong>{UPGRADES[id].name}</strong>
                  <small>
                    {level === 0 ? 'Not owned' : `Lv ${String(level)} · ${current?.desc ?? ''}`}
                  </small>
                  {level > 0 && (
                    <small>Digs down to {toolDepth(id, level, R)} m below sea level</small>
                  )}
                  {next && (
                    <small className="pe-next">
                      Next: {next.desc} · {toolDepth(id, level + 1, R)} m
                    </small>
                  )}
                </div>
                {next ? (
                  <button
                    type="button"
                    className="btn btn--ghost"
                    disabled={e.credits < next.cost}
                    onClick={() => {
                      if (buyUpgrade(e, id)) onBought();
                    }}
                  >
                    ${fmt(next.cost)}
                  </button>
                ) : (
                  <span className="pe-max">MAX</span>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <section>
        <h2>Teleporter</h2>
        <p className="pe-meta">
          {landingPicked || game.landing
            ? 'Landing site locked in. Click the planet to change it.'
            : 'Click the planet to choose a landing site.'}
        </p>
        <button type="button" className="btn pe-beam" onClick={onBeamDown}>
          Beam down
        </button>
      </section>

      <footer className="pe-ship-foot">
        <button
          type="button"
          className="btn btn--ghost"
          onClick={onToggleMute}
          aria-pressed={muted}
        >
          {muted ? 'Sound off' : 'Sound on'}
        </button>
        <button type="button" className="btn btn--ghost" onClick={onSaveQuit}>
          Save &amp; exit
        </button>
      </footer>
    </aside>
  );
}
