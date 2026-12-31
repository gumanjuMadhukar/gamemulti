function sendKey(key: string, down: boolean) {
  window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { key, bubbles: true }));
}

function HoldBtn({ label, k, className = '' }: { label: string; k: string; className?: string }) {
  return (
    <button
      type="button"
      className={`tc-btn ${className}`}
      onPointerDown={(e) => { e.preventDefault(); sendKey(k, true); }}
      onPointerUp={(e) => { e.preventDefault(); sendKey(k, false); }}
      onPointerCancel={() => sendKey(k, false)}
      onPointerLeave={() => sendKey(k, false)}
    >
      {label}
    </button>
  );
}

export function TouchControls() {
  return (
    <div className="touch-pad">
      <div className="tc-left">
        <HoldBtn label="◀" k="a" />
        <HoldBtn label="▶" k="d" />
      </div>
      <div className="tc-mid">
        <HoldBtn label="E" k="e" className="tc-mini" />
        <HoldBtn label="F" k="f" className="tc-mini" />
        <HoldBtn label="Punch" k="j" className="tc-mini" />
        <HoldBtn label="Kick" k="k" className="tc-mini" />
        <HoldBtn label="Horn" k="h" className="tc-mini" />
      </div>
      <div className="tc-right">
        <HoldBtn label="■" k=" " className="tc-brake" />
        <HoldBtn label="▲" k="w" className="tc-gas" />
      </div>
    </div>
  );
}
