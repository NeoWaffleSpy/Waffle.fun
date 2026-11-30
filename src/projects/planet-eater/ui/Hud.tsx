import { useMinerStore } from '../store';

interface Props {
  drillOwned: boolean;
}

export function Hud({ drillOwned }: Props) {
  const hud = useMinerStore((s) => s.hud);
  const locked = useMinerStore((s) => s.locked);
  const toasts = useMinerStore((s) => s.toasts);

  return (
    <div className="pe-hud">
      <div className={`pe-crosshair${hud.canReach ? ' is-active' : ''}`} aria-hidden="true" />

      <div className="pe-toasts" aria-hidden="true">
        {toasts.map((t) => (
          <span key={t.id}>{t.text}</span>
        ))}
      </div>

      <div className="pe-stats">
        <span>
          <small>Credits</small> ${Math.floor(hud.credits).toLocaleString('en-US')}
        </span>
        <span>
          <small>Cargo</small> ${hud.cargoValue.toLocaleString('en-US')}
        </span>
        <span>
          <small>Eaten</small> {(hud.eaten * 100).toFixed(5)}%
        </span>
        {hud.depth > 0.3 && (
          <span>
            <small>Depth</small> {hud.depth.toFixed(1)} m
          </span>
        )}
      </div>

      <div className="pe-tools" aria-label="Tools">
        <span className={hud.tool === 'pickaxe' ? 'is-active' : undefined}>
          <kbd>1</kbd> Pickaxe
        </span>
        <span
          className={`${hud.tool === 'drill' ? 'is-active' : ''}${drillOwned ? '' : ' is-locked'}`}
        >
          <kbd>2</kbd> Drill{drillOwned ? '' : ' (buy on ship)'}
        </span>
        <span className={hud.lamp ? 'is-lit' : undefined}>
          <kbd>F</kbd> Lamp {hud.lamp ? 'on' : 'off'}
        </span>
      </div>

      <p className="pe-hint">
        <kbd>B</kbd> beam up to sell &amp; upgrade
      </p>

      {!locked && (
        <div className="pe-lock">
          <p>
            <strong>Click to play</strong>
          </p>
          <p>
            <kbd>W</kbd>
            <kbd>A</kbd>
            <kbd>S</kbd>
            <kbd>D</kbd> move · mouse look · <kbd>Space</kbd> jump · <kbd>Shift</kbd> run
            <br />
            hold click to mine · <kbd>1</kbd>/<kbd>2</kbd> tools · <kbd>F</kbd> headlamp ·{' '}
            <kbd>B</kbd> beam up · <kbd>Esc</kbd> release mouse
          </p>
        </div>
      )}
    </div>
  );
}
