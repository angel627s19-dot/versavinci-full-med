import React from 'react';

// Deterministic crisp SVG barcode renderer for medicine labels
export default function BarcodeSvg({ value = '', height = 44, showText = true }) {
  const code = String(value || '00000000');
  const bars = [];
  let x = 4;

  // Start guard
  bars.push({ x, w: 2 }); x += 3;
  bars.push({ x, w: 1 }); x += 3;

  for (let i = 0; i < code.length; i++) {
    const ch = code.charCodeAt(i);
    const pattern = [
      ((ch >> 0) & 1) + 1,
      ((ch >> 1) & 1) + 1,
      ((ch >> 2) & 1) + 1,
      ((ch >> 3) & 1) + 1,
    ];
    for (let j = 0; j < pattern.length; j++) {
      if (j % 2 === 0) {
        bars.push({ x, w: pattern[j] });
      }
      x += pattern[j] + 1;
    }
  }

  // Stop guard
  bars.push({ x, w: 1 }); x += 2;
  bars.push({ x, w: 2 }); x += 6;

  return (
    <div className="inline-flex flex-col items-center bg-white px-2 py-1 rounded border border-slate-200">
      <svg width={x} height={height} viewBox={`0 0 ${x} ${height}`} className="block">
        {bars.map((b, idx) => (
          <rect key={idx} x={b.x} y={2} width={b.w} height={height - 4} fill="#0f172a" />
        ))}
      </svg>
      {showText && <span className="mt-0.5 font-mono text-[11px] tracking-widest text-slate-700">{code}</span>}
    </div>
  );
}
