import React, { useEffect, useMemo, useRef, useState } from 'react';
import { getSymbolBadgeColor, getSymbolBadgeText } from '../../constants/markets';
import type { SymbolInfo } from '../../types/trading';
import {
  getExchangeLogoUrl,
  getLogoCacheKey,
  getLogoUrlDims,
  getSymbolLogoSpec,
  isLogoUrlFailed,
  markLogoUrlFailed,
  requestTvLogoResolution,
  setLogoUrlDims,
  subscribeTvLogoUpdate,
} from '../../utils/symbolLogos';

interface ScaledLogoImgProps {
  urls: string[];
  size: number;
  fallbackBg: string;
  fallbackColor?: string;
  fallbackLabel: string;
  fontSize?: number;
  style?: React.CSSProperties;
  className?: string;
  onExhausted?: () => void;
}

const ScaledLogoImg: React.FC<ScaledLogoImgProps> = React.memo(
  ({
    urls,
    size,
    fallbackBg,
    fallbackColor = '#FFFFFF',
    fallbackLabel,
    fontSize,
    style,
    className = '',
    onExhausted,
  }) => {
    const [, setFailTick] = useState(0);
    const imgRef = useRef<HTMLImageElement | null>(null);
    const urlsKey = urls.join('|');

    const activeUrl = useMemo(() => {
      for (const u of urls) {
        if (!isLogoUrlFailed(u)) return u;
      }
      return null;
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [urlsKey, urls]);

    const [resolvedUrl, setResolvedUrl] = useState<string | null>(activeUrl);
    const [dims, setDims] = useState<{ w: number; h: number } | null>(() =>
      activeUrl ? getLogoUrlDims(activeUrl) ?? null : null
    );

    useEffect(() => {
      const next = urls.find((u) => !isLogoUrlFailed(u)) ?? null;
      setResolvedUrl(next);
      setDims(next ? getLogoUrlDims(next) ?? null : null);
      if (!next && onExhausted) onExhausted();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [urlsKey]);

    useEffect(() => {
      if (!resolvedUrl) return;
      const cached = getLogoUrlDims(resolvedUrl);
      if (cached) {
        setDims(cached);
        return;
      }
      const el = imgRef.current;
      if (el && el.complete && el.naturalWidth > 0 && el.naturalHeight > 0) {
        setLogoUrlDims(resolvedUrl, el.naturalWidth, el.naturalHeight);
        setDims({ w: el.naturalWidth, h: el.naturalHeight });
      }
    }, [resolvedUrl]);

    const handleLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
      if (!resolvedUrl) return;
      const el = e.currentTarget;
      const w = el.naturalWidth;
      const h = el.naturalHeight;
      if (w > 0 && h > 0) {
        setLogoUrlDims(resolvedUrl, w, h);
        setDims({ w, h });
      } else {
        handleError();
      }
    };

    const handleError = () => {
      if (!resolvedUrl) return;
      markLogoUrlFailed(resolvedUrl);
      const next = urls.find((u) => !isLogoUrlFailed(u)) ?? null;
      setResolvedUrl(next);
      setDims(next ? getLogoUrlDims(next) ?? null : null);
      setFailTick((t) => t + 1);
      if (!next && onExhausted) onExhausted();
    };

    const computedFontSize = fontSize ?? Math.max(7, Math.round(size * 0.36));
    const showFallback = !resolvedUrl || !dims;

    return (
      <span
        className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full select-none ${className}`}
        style={{
          width: `${size}px`,
          height: `${size}px`,
          backgroundColor: showFallback ? fallbackBg : 'transparent',
          color: fallbackColor,
          fontSize: `${computedFontSize}px`,
          fontWeight: 700,
          lineHeight: 1,
          ...style,
        }}
        aria-hidden="true"
      >
        {showFallback && fallbackLabel}
        {resolvedUrl && (
          <img
            ref={imgRef}
            src={resolvedUrl}
            alt=""
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            draggable={false}
            onLoad={handleLoad}
            onError={handleError}
            style={
              dims
                ? {
                    position: 'absolute',
                    left: '50%',
                    top: '50%',
                    width: `${dims.w}px`,
                    height: `${dims.h}px`,
                    maxWidth: 'none',
                    maxHeight: 'none',
                    transform: `translate(-50%, -50%) scale(${Math.min(size / dims.w, size / dims.h)})`,
                    transformOrigin: 'center center',
                    opacity: 1,
                    pointerEvents: 'none',
                  }
                : {
                    position: 'absolute',
                    left: 0,
                    top: 0,
                    maxWidth: 'none',
                    maxHeight: 'none',
                    opacity: 0,
                    pointerEvents: 'none',
                  }
            }
          />
        )}
      </span>
    );
  }
);

ScaledLogoImg.displayName = 'ScaledLogoImg';

export interface SymbolLogoProps {
  info: SymbolInfo;
  size: number;
  ringColor?: string;
  className?: string;
}

export const SymbolLogo: React.FC<SymbolLogoProps> = React.memo(
  ({ info, size, ringColor = 'var(--tv-bg-panel)', className = '' }) => {
    const cacheKey = getLogoCacheKey(info);
    const [logoRev, setLogoRev] = useState(0);

    useEffect(() => {
      return subscribeTvLogoUpdate(cacheKey, () => setLogoRev((r) => r + 1));
    }, [cacheKey]);

    const spec = useMemo(
      () => getSymbolLogoSpec(info, size),
      // eslint-disable-next-line react-hooks/exhaustive-deps
      [info.symbol, info.baseAsset, info.quoteAsset, info.category, info.contractType, size, logoRev]
    );

    useEffect(() => {
      if (spec.kind === 'single' && spec.pendingLookup) {
        requestTvLogoResolution(info);
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [spec, info.symbol, info.baseAsset, info.quoteAsset, info.category, info.contractType, info.exchange, info.providerSymbol]);

    const fallbackBg = getSymbolBadgeColor(info);
    const fallbackLabel = getSymbolBadgeText(info);
    const [baseFailed, setBaseFailed] = useState(false);
    const [quoteFailed, setQuoteFailed] = useState(false);

    useEffect(() => {
      setBaseFailed(false);
      setQuoteFailed(false);
    }, [info.symbol, info.baseAsset, info.quoteAsset]);

    if (spec.kind === 'forex_pair' && !(baseFailed && quoteFailed)) {
      const flagSize = Math.round(size * 0.68);
      const ringWidth = size >= 28 ? 1.5 : 1;
      const flagFontSize = Math.max(6, Math.round(flagSize * 0.42));

      return (
        <span
          className={`relative inline-block shrink-0 ${className}`}
          style={{ width: `${size}px`, height: `${size}px` }}
          aria-hidden="true"
        >
          <ScaledLogoImg
            urls={spec.quoteUrls}
            size={flagSize}
            fallbackBg="#1976D2"
            fallbackLabel={info.quoteAsset.slice(0, 2)}
            fontSize={flagFontSize}
            onExhausted={() => setQuoteFailed(true)}
            style={{
              position: 'absolute',
              top: 0,
              right: 0,
            }}
          />
          <ScaledLogoImg
            urls={spec.baseUrls}
            size={flagSize}
            fallbackBg={fallbackBg}
            fallbackLabel={info.baseAsset.slice(0, 2)}
            fontSize={flagFontSize}
            onExhausted={() => setBaseFailed(true)}
            style={{
              position: 'absolute',
              bottom: 0,
              left: 0,
              zIndex: 1,
              boxShadow: `0 0 0 ${ringWidth}px ${ringColor}`,
            }}
          />
        </span>
      );
    }

    const urls = spec.kind === 'single' ? spec.urls : [];
    const fontSize =
      size >= 32 ? 12 : size >= 22 ? 9.5 : size >= 18 ? 8 : 7.5;

    return (
      <ScaledLogoImg
        urls={urls}
        size={size}
        fallbackBg={fallbackBg}
        fallbackLabel={fallbackLabel}
        fontSize={fontSize}
        className={className}
      />
    );
  }
);

SymbolLogo.displayName = 'SymbolLogo';

export interface ExchangeLogoProps {
  exchange: string;
  isMt5Active?: boolean;
  size?: number;
  fallbackBg: string;
  fallbackColor: string;
  fallbackLabel: string;
}

export const ExchangeLogo: React.FC<ExchangeLogoProps> = React.memo(
  ({
    exchange,
    isMt5Active = false,
    size = 22,
    fallbackBg,
    fallbackColor,
    fallbackLabel,
  }) => {
    const logoUrl = useMemo(
      () => getExchangeLogoUrl(exchange, isMt5Active),
      [exchange, isMt5Active]
    );
    const fontSize = size >= 22 ? 10 : 8.5;

    if (!logoUrl) {
      return (
        <span
          className="inline-flex shrink-0 items-center justify-center rounded-full font-bold select-none"
          style={{
            width: `${size}px`,
            height: `${size}px`,
            backgroundColor: fallbackBg,
            color: fallbackColor,
            fontSize: `${fontSize}px`,
            lineHeight: 1,
          }}
          aria-hidden="true"
        >
          {fallbackLabel}
        </span>
      );
    }

    return (
      <ScaledLogoImg
        urls={[logoUrl]}
        size={size}
        fallbackBg={fallbackBg}
        fallbackColor={fallbackColor}
        fallbackLabel={fallbackLabel}
        fontSize={fontSize}
      />
    );
  }
);

ExchangeLogo.displayName = 'ExchangeLogo';
