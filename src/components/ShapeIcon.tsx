import React, { useId } from 'react';
import { JELLY_PALETTE, normalizeColorId, normalizeMaterialId } from '../palette';
import { JellyColorId, JellyMaterialId, ShapeKind } from '../types';

interface ShapeIconProps {
  shape: ShapeKind;
  color: JellyColorId;
  material?: JellyMaterialId;
  isReward?: boolean;
  size?: number;
  className?: string;
}

export const ShapeIcon: React.FC<ShapeIconProps> = React.memo(({
  shape,
  color,
  material,
  isReward = false,
  size = 22,
  className,
}) => {
  const uid = useId().replace(/:/g, '');
  const cid = normalizeColorId(color);
  const mid = isReward ? 'metallic' : normalizeMaterialId(material);
  const pal = JELLY_PALETTE[cid];
  const baseHex = isReward ? '#ffbf24' : pal.baseHex;
  const tipHex = isReward ? '#fff6bf' : pal.tipHex;
  const shadowHex = isReward ? '#8f5800' : pal.shadowHex;
  const gradId = `jg_${uid}`;
  const glossId = `jgl_${uid}`;

  const glossOpacity =
    mid === 'glossy' ? 0.92 : mid === 'metallic' ? 0.72 : mid === 'jelly' ? 0.56 : 0.14;
  const shapeOpacity = mid === 'jelly' ? 0.8 : 1.0;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      className={className}
      aria-hidden="true"
      style={{ flexShrink: 0, filter: 'drop-shadow(0 1px 2px rgba(4, 42, 68, 0.22))' }}
    >
      <defs>
        <radialGradient id={gradId} cx="35%" cy="25%" r="80%">
          <stop offset="0%" stopColor={mid === 'matte' ? baseHex : tipHex} />
          <stop offset="52%" stopColor={baseHex} />
          <stop offset="100%" stopColor={mid === 'metallic' ? shadowHex : baseHex} />
        </radialGradient>
        <linearGradient id={glossId} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity={glossOpacity} />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0.04" />
        </linearGradient>
      </defs>

      {shape === 'circle' && (
        <g opacity={shapeOpacity}>
          <circle cx="16" cy="16" r="12.4" fill={`url(#${gradId})`} stroke={shadowHex} strokeWidth="1.2" />
          <ellipse cx="16" cy="10.2" rx="8" ry="4.4" fill={`url(#${glossId})`} />
        </g>
      )}

      {shape === 'triangle' && (
        <g opacity={shapeOpacity}>
          <path
            d="M16 3.5 C17.7 3.5 18.9 4.5 19.7 6 L28.4 22.8 C29.5 25 27.9 27.8 25.3 27.8 L6.7 27.8 C4.1 27.8 2.5 25 3.6 22.8 L12.3 6 C13.1 4.5 14.3 3.5 16 3.5 Z"
            fill={`url(#${gradId})`}
            stroke={shadowHex}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <path
            d="M16 6.2 C16.9 6.2 17.6 6.7 18.1 7.6 L21.8 14.8 Q16 12.6 10.2 14.8 L13.9 7.6 C14.4 6.7 15.1 6.2 16 6.2 Z"
            fill={`url(#${glossId})`}
          />
        </g>
      )}

      {shape === 'square' && (
        <g opacity={shapeOpacity}>
          <rect
            x="3.8"
            y="3.8"
            width="24.4"
            height="24.4"
            rx="8.2"
            ry="8.2"
            fill={`url(#${gradId})`}
            stroke={shadowHex}
            strokeWidth="1.2"
          />
          <rect x="6.2" y="5.8" width="19.6" height="8.8" rx="4.4" fill={`url(#${glossId})`} />
        </g>
      )}

      {isReward && (
        <ellipse
          cx="16"
          cy="5.2"
          rx="6.2"
          ry="1.8"
          fill="none"
          stroke="#ffe45e"
          strokeWidth="1.8"
        />
      )}

      <circle cx="12.6" cy={shape === 'triangle' ? 19.6 : 16.8} r="1.45" fill="#071a30" />
      <circle cx="19.4" cy={shape === 'triangle' ? 19.6 : 16.8} r="1.45" fill="#071a30" />
      <circle cx="13.1" cy={shape === 'triangle' ? 19.1 : 16.25} r="0.58" fill="#ffffff" />
      <circle cx="19.9" cy={shape === 'triangle' ? 19.1 : 16.25} r="0.58" fill="#ffffff" />
    </svg>
  );
});
