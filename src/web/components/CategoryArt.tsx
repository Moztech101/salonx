/** Small animated illustrations that stand in for a photo until a real one exists. Pure SVG + CSS, no images to load. */
export function CategoryArt({ cat }: { cat?: string }) {
  const kind = cat?.startsWith('food') ? 'food' : cat?.startsWith('places') ? 'places' : cat?.startsWith('fashion') ? 'fashion' : 'shops';
  return (
    <svg className={`art art-${kind}`} viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
      {kind === 'food' && <>
        <ellipse cx="200" cy="190" rx="150" ry="62" fill="rgba(0,0,0,.18)" />
        <ellipse cx="200" cy="170" rx="140" ry="64" fill="#FBF3E6" /><ellipse cx="200" cy="170" rx="106" ry="46" fill="#EFE2CC" />
        <ellipse cx="170" cy="158" rx="52" ry="26" fill="#FFF6DC" className="bob" /><ellipse cx="238" cy="162" rx="34" ry="18" fill="#B5662F" />
        <circle cx="214" cy="186" r="8" fill="#5A8B3C" /><circle cx="232" cy="190" r="8" fill="#5A8B3C" /><circle cx="196" cy="190" r="8" fill="#5A8B3C" />
        <path className="steam s1" d="M160 110c-14-14 14-24 0-40" /><path className="steam s2" d="M200 108c-14-14 14-24 0-44" /><path className="steam s3" d="M240 110c-14-14 14-24 0-40" />
      </>}
      {kind === 'places' && <>
        <circle className="sun" cx="290" cy="92" r="40" fill="#FFE9B0" />
        <path d="M0 175 L70 110 L140 160 L230 100 L310 165 L400 130 L400 300 L0 300Z" fill="#2F6B4F" opacity=".85" />
        <g className="waves"><path d="M-400 205q50-18 100 0t100 0t100 0t100 0t100 0t100 0t100 0t100 0V300H-400Z" fill="#2B7C95" opacity=".9" /></g>
        <g className="waves w2"><path d="M-400 235q50-16 100 0t100 0t100 0t100 0t100 0t100 0t100 0t100 0V300H-400Z" fill="#1B5C77" /></g>
        <path d="M70 260 Q86 190 78 130" stroke="#4A2F1D" strokeWidth="7" fill="none" strokeLinecap="round" />
        <g className="sway" fill="#2E8B57"><path d="M78 130q-40-6-58 22q30-14 58-22Z" /><path d="M78 130q40-12 66 12q-34-6-66-12Z" /><path d="M78 130q-18-34-50-34q28 6 50 34Z" /><path d="M78 130q18-38 54-34q-30 6-54 34Z" /></g>
      </>}
      {kind === 'shops' && <>
        <rect x="40" y="98" width="320" height="170" rx="6" fill="#4E3D33" />
        <g className="awning">{[0, 1, 2, 3, 4, 5, 6, 7].map((i) => <path key={i} d={`M${40 + i * 40} 58h40l8 46h-56z`} fill={i % 2 ? '#F6EEE0' : '#B4532A'} />)}</g>
        <rect x="60" y="122" width="190" height="104" rx="4" fill="#DCE8E9" />
        {[0, 1, 2, 3, 4].map((i) => <rect key={i} className="box" style={{ animationDelay: `${i * 0.35}s` }} x={72 + i * 36} y={150 + (i % 2) * 14} width="26" height="30" rx="3" fill={['#D6603C', '#3E8296', '#E7BC47', '#6E9C54', '#C06A8B'][i]} />)}
        <rect x="272" y="122" width="64" height="146" rx="4" fill="#7C4D31" /><circle cx="324" cy="198" r="4" fill="#F0D27A" />
      </>}
      {kind === 'fashion' && <>
        <g className="spin">{Array.from({ length: 20 }, (_, i) => <g key={i} transform={`translate(${(i % 5) * 100 - 10} ${Math.floor(i / 5) * 90 - 6})`}><circle r="38" cx="50" cy="45" fill={['#CC4A2C', '#1A4660', '#F0B93B', '#B83A5E'][i % 4]} /><circle r="26" cx="50" cy="45" fill="#FAF3E6" /><circle r="14" cx="50" cy="45" fill={['#F0B93B', '#CC4A2C', '#1A4660', '#F0B93B'][i % 4]} /></g>)}</g>
        <path className="dress" d="M200 40l-30 44 14 78-58 112h148l-58-112 14-78z" fill="#1F1C22" /><circle cx="200" cy="30" r="12" fill="none" stroke="#1F1C22" strokeWidth="5" />
      </>}
    </svg>
  );
}
