import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import {
  extractCryptoBaseAsset,
  fetchCoinIntel,
  fetchMonitoringList,
  formatCompactSupply,
  formatCompactUsd,
  type CoinIntelInfo,
  type MonitoringCoinItem,
} from '../../services/marketIntel';

interface CoinIntelPopoverProps {
  activeSymbol: string;
  isCryptoActive: boolean;
  onSelectChartSymbol: (symbol: string) => void;
  onClose: () => void;
}

export const CoinIntelPopover: React.FC<CoinIntelPopoverProps> = ({
  activeSymbol,
  isCryptoActive,
  onSelectChartSymbol,
  onClose,
}) => {
  const initialQuery = useMemo(() => {
    if (isCryptoActive) {
      return extractCryptoBaseAsset(activeSymbol) || activeSymbol;
    }
    return 'BTC';
  }, [activeSymbol, isCryptoActive]);

  const [tab, setTab] = useState<'detail' | 'monitoring'>('detail');
  const [queryInput, setQueryInput] = useState(initialQuery);
  const [inspectedSymbol, setInspectedSymbol] = useState(isCryptoActive ? activeSymbol : 'BTCUSDT');
  const [coinInfo, setCoinInfo] = useState<CoinIntelInfo | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [monitoringCoins, setMonitoringCoins] = useState<MonitoringCoinItem[]>([]);
  const [monitoringUpdatedAt, setMonitoringUpdatedAt] = useState<number>(0);
  const [monitoringLoading, setMonitoringLoading] = useState(false);
  const [monitoringFilter, setMonitoringFilter] = useState('');

  const inputRef = useRef<HTMLInputElement>(null);

  const loadCoin = useCallback(async (sym: string, force = false) => {
    const clean = sym.trim().toUpperCase();
    if (!clean) return;
    setLoading(true);
    setError(null);
    try {
      const info = await fetchCoinIntel(clean, force);
      setCoinInfo(info);
    } catch (err) {
      setError(`Không thể tải dữ liệu cho ${clean}: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadMonitoring = useCallback(async (force = false) => {
    setMonitoringLoading(true);
    try {
      const res = await fetchMonitoringList(force);
      setMonitoringCoins(res.coins || []);
      setMonitoringUpdatedAt(res.updatedAt || Date.now());
    } catch {
      // keep existing list
    } finally {
      setMonitoringLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCoin(inspectedSymbol);
    void loadMonitoring();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (isCryptoActive && activeSymbol) {
      setInspectedSymbol(activeSymbol);
      setQueryInput(extractCryptoBaseAsset(activeSymbol) || activeSymbol);
      void loadCoin(activeSymbol);
    }
  }, [activeSymbol, isCryptoActive, loadCoin]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = queryInput.trim().toUpperCase();
    if (!clean) return;
    setInspectedSymbol(clean);
    setTab('detail');
    void loadCoin(clean, true);
  };

  const filteredMonitoring = useMemo(() => {
    const q = monitoringFilter.trim().toUpperCase();
    if (!q) return monitoringCoins;
    return monitoringCoins.filter(
      (c) =>
        c.baseAsset.includes(q) ||
        c.symbol.includes(q) ||
        c.name.toUpperCase().includes(q)
    );
  }, [monitoringCoins, monitoringFilter]);

  const volToMcapRatio = useMemo(() => {
    if (!coinInfo?.marketCap || coinInfo.marketCap <= 0) return null;
    const vol = coinInfo.spotVolume24h ?? coinInfo.globalVolume24h ?? null;
    if (vol === null || vol <= 0) return null;
    return (vol / coinInfo.marketCap) * 100;
  }, [coinInfo]);

  const isPositive = (coinInfo?.change24hPct ?? 0) >= 0;

  return (
    <div
      className="tv-modal-enter absolute bottom-0 left-[54px] z-50 flex w-[332px] max-w-[calc(100vw-68px)] flex-col overflow-hidden rounded-[8px]"
      style={{
        backgroundColor: 'var(--tv-bg-elevated)',
        border: '1px solid var(--tv-border)',
        boxShadow: 'var(--tv-shadow)',
        color: 'var(--tv-text-primary)',
      }}
      onMouseDown={(e) => e.stopPropagation()}
      data-testid="coin-intel-popover"
    >
      {/* Header */}
      <div
        className="flex items-center justify-between px-3 py-2"
        style={{ borderBottom: '1px solid var(--tv-border-subtle)' }}
      >
        <div className="flex items-center gap-2">
          <span className="text-[13px] font-semibold" style={{ color: 'var(--tv-text-bright)' }}>
            Kiểm tra Coin
          </span>
          <span
            className="rounded px-1.5 py-0.5 text-[10px] font-medium"
            style={{
              backgroundColor: 'var(--tv-bg-active)',
              color: 'var(--tv-text-secondary)',
            }}
          >
            Market Cap · Vol · Monitoring
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            className="tv-btn flex h-6 w-6 items-center justify-center rounded"
            title="Làm mới dữ liệu"
            onClick={() => {
              if (tab === 'detail') {
                void loadCoin(inspectedSymbol, true);
              } else {
                void loadMonitoring(true);
              }
            }}
          >
            <RefreshCw size={13} className={loading || monitoringLoading ? 'animate-spin' : ''} />
          </button>
          <button
            type="button"
            className="tv-btn flex h-6 w-6 items-center justify-center rounded"
            title="Đóng"
            onClick={onClose}
          >
            <X size={14} />
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div
        className="flex px-2 pt-1.5"
        style={{ borderBottom: '1px solid var(--tv-border-subtle)' }}
      >
        <button
          type="button"
          className="relative flex-1 pb-2 text-[12px] font-medium transition-colors"
          style={{
            color: tab === 'detail' ? 'var(--tv-text-bright)' : 'var(--tv-text-secondary)',
          }}
          onClick={() => setTab('detail')}
        >
          Chi tiết Coin
          {tab === 'detail' && (
            <span
              className="absolute bottom-0 left-2 right-2 h-[2px] rounded-full"
              style={{ backgroundColor: 'var(--tv-accent)' }}
            />
          )}
        </button>
        <button
          type="button"
          className="relative flex flex-1 items-center justify-center gap-1.5 pb-2 text-[12px] font-medium transition-colors"
          style={{
            color: tab === 'monitoring' ? 'var(--tv-text-bright)' : 'var(--tv-text-secondary)',
          }}
          onClick={() => setTab('monitoring')}
        >
          <span>Monitoring</span>
          <span
            className="rounded-full px-1.5 text-[10px] font-semibold leading-[15px]"
            style={{
              backgroundColor:
                monitoringCoins.length > 0 ? 'rgba(242, 54, 69, 0.18)' : 'var(--tv-bg-active)',
              color: monitoringCoins.length > 0 ? '#F23645' : 'var(--tv-text-secondary)',
            }}
          >
            {monitoringCoins.length}
          </span>
          {tab === 'monitoring' && (
            <span
              className="absolute bottom-0 left-2 right-2 h-[2px] rounded-full"
              style={{ backgroundColor: 'var(--tv-accent)' }}
            />
          )}
        </button>
      </div>

      {tab === 'detail' ? (
        <div className="flex flex-col gap-2.5 p-3">
          {/* Search Form */}
          <form onSubmit={handleSubmit} className="flex items-center gap-1.5">
            <div
              className="flex flex-1 items-center gap-1.5 rounded-[6px] px-2 py-1.5"
              style={{
                backgroundColor: 'var(--tv-bg-panel)',
                border: '1px solid var(--tv-border)',
              }}
            >
              <Search size={13} style={{ color: 'var(--tv-text-secondary)' }} />
              <input
                ref={inputRef}
                type="text"
                value={queryInput}
                onChange={(e) => setQueryInput(e.target.value.toUpperCase())}
                placeholder="Nhập mã coin (VD: BTC, AVA...)"
                className="w-full bg-transparent text-[12.5px] uppercase outline-none"
                style={{ color: 'var(--tv-text-bright)' }}
                data-testid="coin-intel-input"
              />
            </div>
            <button
              type="submit"
              className="h-[32px] shrink-0 rounded-[6px] px-2.5 text-[12px] font-medium text-white transition-opacity hover:opacity-90"
              style={{ backgroundColor: 'var(--tv-accent)' }}
              disabled={loading}
            >
              Kiểm tra
            </button>
          </form>

          {loading && !coinInfo && (
            <div
              className="flex items-center justify-center gap-2 py-8 text-[12px]"
              style={{ color: 'var(--tv-text-secondary)' }}
            >
              <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-[#2962FF] border-t-transparent" />
              Đang kiểm tra {inspectedSymbol}...
            </div>
          )}

          {error && (
            <div
              className="rounded-[6px] px-2.5 py-2 text-[12px]"
              style={{
                backgroundColor: 'rgba(242, 54, 69, 0.12)',
                border: '1px solid rgba(242, 54, 69, 0.35)',
                color: '#F23645',
              }}
            >
              {error}
            </div>
          )}

          {coinInfo && (
            <>
              {/* Coin Header */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  {coinInfo.image && (
                    <img
                      src={coinInfo.image}
                      alt={coinInfo.baseAsset}
                      className="h-6 w-6 shrink-0 rounded-full"
                    />
                  )}
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span
                        className="text-[14px] font-bold"
                        style={{ color: 'var(--tv-text-bright)' }}
                      >
                        {coinInfo.baseAsset}
                      </span>
                      {coinInfo.marketCapRank !== null && (
                        <span
                          className="rounded px-1 py-0.5 text-[10px] font-medium"
                          style={{
                            backgroundColor: 'var(--tv-bg-active)',
                            color: 'var(--tv-text-secondary)',
                          }}
                        >
                          #{coinInfo.marketCapRank}
                        </span>
                      )}
                    </div>
                    <div
                      className="truncate text-[11px]"
                      style={{ color: 'var(--tv-text-secondary)' }}
                    >
                      {coinInfo.name}
                    </div>
                  </div>
                </div>
                <div className="text-right tabular-nums">
                  <div
                    className="text-[14px] font-semibold"
                    style={{ color: 'var(--tv-text-bright)' }}
                  >
                    {coinInfo.price !== null
                      ? `$${coinInfo.price < 1 ? coinInfo.price.toFixed(6).replace(/0+$/, '').replace(/\.$/, '') : coinInfo.price.toLocaleString('en-US', { maximumFractionDigits: 4 })}`
                      : '—'}
                  </div>
                  {coinInfo.change24hPct !== null && (
                    <div
                      className="text-[11px] font-medium"
                      style={{ color: isPositive ? 'var(--tv-up)' : 'var(--tv-down)' }}
                    >
                      {isPositive ? '+' : ''}
                      {coinInfo.change24hPct.toFixed(2)}% (24h)
                    </div>
                  )}
                </div>
              </div>

              {/* Monitoring Status Banner */}
              {coinInfo.isMonitoring ? (
                <div
                  className="rounded-[6px] p-2.5"
                  style={{
                    backgroundColor: 'rgba(242, 54, 69, 0.14)',
                    border: '1px solid rgba(242, 54, 69, 0.55)',
                  }}
                  data-testid="coin-intel-monitoring-status"
                >
                  <div className="flex items-start gap-2">
                    <AlertTriangle size={16} className="mt-0.5 shrink-0 text-[#F23645]" />
                    <div className="min-w-0 flex-1">
                      <div className="text-[12px] font-bold leading-tight text-[#F23645]">
                        CẢNH BÁO: NẰM TRONG DANH SÁCH MONITORING BINANCE
                      </div>
                      <div
                        className="mt-0.5 text-[11px] leading-snug"
                        style={{ color: 'var(--tv-text-primary)' }}
                      >
                        Token có biến động và rủi ro cao hơn, Binance có thể xem xét huỷ niêm yết.
                      </div>
                      {coinInfo.tags.length > 0 && (
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          {coinInfo.tags.map((tag) => {
                            const isMon = tag.toLowerCase() === 'monitoring';
                            return (
                              <span
                                key={tag}
                                className="rounded px-1.5 py-0.5 text-[10px] font-medium"
                                style={{
                                  backgroundColor: isMon
                                    ? 'rgba(242, 54, 69, 0.25)'
                                    : 'rgba(255, 255, 255, 0.08)',
                                  color: isMon ? '#FF6B78' : 'var(--tv-text-secondary)',
                                }}
                              >
                                {tag}
                              </span>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ) : coinInfo.isOnBinanceSpot ? (
                <div
                  className="rounded-[6px] p-2.5"
                  style={{
                    backgroundColor: 'rgba(8, 153, 129, 0.12)',
                    border: '1px solid rgba(8, 153, 129, 0.42)',
                  }}
                  data-testid="coin-intel-monitoring-status"
                >
                  <div className="flex items-start gap-2">
                    <CheckCircle2 size={15} className="mt-0.5 shrink-0 text-[#089981]" />
                    <div className="min-w-0 flex-1">
                      <div className="text-[12px] font-semibold text-[#089981]">
                        Không nằm trong danh sách Monitoring Binance
                      </div>
                      {coinInfo.tags.length > 0 && (
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          {coinInfo.tags.slice(0, 6).map((tag) => (
                            <span
                              key={tag}
                              className="rounded px-1.5 py-0.5 text-[10px]"
                              style={{
                                backgroundColor: 'var(--tv-bg-active)',
                                color: 'var(--tv-text-secondary)',
                              }}
                            >
                              {tag}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                <div
                  className="rounded-[6px] px-2.5 py-2 text-[11.5px]"
                  style={{
                    backgroundColor: 'var(--tv-bg-panel)',
                    border: '1px solid var(--tv-border)',
                    color: 'var(--tv-text-secondary)',
                  }}
                  data-testid="coin-intel-monitoring-status"
                >
                  Không niêm yết trên Binance Spot — không có nhãn Monitoring Spot.
                </div>
              )}

              {/* Metrics Grid */}
              <div className="grid grid-cols-2 gap-2">
                <div
                  className="rounded-[6px] px-2.5 py-2"
                  style={{
                    backgroundColor: 'var(--tv-bg-panel)',
                    border: '1px solid var(--tv-border-subtle)',
                  }}
                >
                  <div className="text-[10.5px]" style={{ color: 'var(--tv-text-secondary)' }}>
                    Market Cap
                  </div>
                  <div
                    className="mt-0.5 text-[13.5px] font-semibold tabular-nums"
                    style={{ color: 'var(--tv-text-bright)' }}
                  >
                    {formatCompactUsd(coinInfo.marketCap)}
                  </div>
                  <div
                    className="mt-0.5 truncate text-[10px] tabular-nums"
                    style={{ color: 'var(--tv-text-secondary)' }}
                  >
                    Supply: {formatCompactSupply(coinInfo.circulatingSupply)}
                  </div>
                </div>

                <div
                  className="rounded-[6px] px-2.5 py-2"
                  style={{
                    backgroundColor: 'var(--tv-bg-panel)',
                    border: '1px solid var(--tv-border-subtle)',
                  }}
                >
                  <div className="text-[10.5px]" style={{ color: 'var(--tv-text-secondary)' }}>
                    Vol 24h (Spot)
                  </div>
                  <div
                    className="mt-0.5 text-[13.5px] font-semibold tabular-nums"
                    style={{ color: 'var(--tv-text-bright)' }}
                  >
                    {formatCompactUsd(coinInfo.spotVolume24h)}
                  </div>
                  <div
                    className="mt-0.5 truncate text-[10px]"
                    style={{ color: 'var(--tv-text-secondary)' }}
                  >
                    {coinInfo.spotSymbol ?? 'Không có Spot'}
                  </div>
                </div>

                <div
                  className="rounded-[6px] px-2.5 py-2"
                  style={{
                    backgroundColor: 'var(--tv-bg-panel)',
                    border: '1px solid var(--tv-border-subtle)',
                  }}
                >
                  <div className="text-[10.5px]" style={{ color: 'var(--tv-text-secondary)' }}>
                    {coinInfo.futuresVolume24h !== null ? 'Vol 24h (Futures)' : 'Vol 24h (Global)'}
                  </div>
                  <div
                    className="mt-0.5 text-[13.5px] font-semibold tabular-nums"
                    style={{ color: 'var(--tv-text-bright)' }}
                  >
                    {formatCompactUsd(coinInfo.futuresVolume24h ?? coinInfo.globalVolume24h)}
                  </div>
                  <div
                    className="mt-0.5 truncate text-[10px]"
                    style={{ color: 'var(--tv-text-secondary)' }}
                  >
                    {coinInfo.futuresSymbol ?? (coinInfo.globalVolume24h ? 'CoinGecko 24h' : '—')}
                  </div>
                </div>

                <div
                  className="rounded-[6px] px-2.5 py-2"
                  style={{
                    backgroundColor: 'var(--tv-bg-panel)',
                    border: '1px solid var(--tv-border-subtle)',
                  }}
                >
                  <div className="text-[10.5px]" style={{ color: 'var(--tv-text-secondary)' }}>
                    Vol 24h / Market Cap
                  </div>
                  <div
                    className="mt-0.5 text-[13.5px] font-semibold tabular-nums"
                    style={{ color: 'var(--tv-text-bright)' }}
                  >
                    {volToMcapRatio !== null ? `${volToMcapRatio.toFixed(2)}%` : '—'}
                  </div>
                  <div
                    className="mt-0.5 truncate text-[10px]"
                    style={{ color: 'var(--tv-text-secondary)' }}
                  >
                    {coinInfo.fdv ? `FDV: ${formatCompactUsd(coinInfo.fdv)}` : 'Tỷ lệ thanh khoản'}
                  </div>
                </div>
              </div>

              {/* Footer Info */}
              <div
                className="flex items-center justify-between pt-0.5 text-[10.5px]"
                style={{ color: 'var(--tv-text-secondary)' }}
              >
                <span>Nguồn: {coinInfo.source}</span>
                {coinInfo.spotSymbol && coinInfo.spotSymbol !== activeSymbol.toUpperCase() && (
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 font-medium hover:underline"
                    style={{ color: 'var(--tv-accent)' }}
                    onClick={() => {
                      onSelectChartSymbol(coinInfo.spotSymbol!);
                      onClose();
                    }}
                  >
                    Mở chart {coinInfo.spotSymbol}
                    <ExternalLink size={11} />
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      ) : (
        <div className="flex flex-col p-2.5">
          <div
            className="mb-2 flex items-center gap-1.5 rounded-[6px] px-2 py-1.5"
            style={{
              backgroundColor: 'var(--tv-bg-panel)',
              border: '1px solid var(--tv-border)',
            }}
          >
            <Search size={13} style={{ color: 'var(--tv-text-secondary)' }} />
            <input
              type="text"
              value={monitoringFilter}
              onChange={(e) => setMonitoringFilter(e.target.value)}
              placeholder="Lọc coin trong Monitoring..."
              className="w-full bg-transparent text-[12px] outline-none"
              style={{ color: 'var(--tv-text-bright)' }}
            />
          </div>

          <div
            className="grid grid-cols-[1fr_76px_76px] px-1.5 pb-1 text-[10px] font-medium uppercase"
            style={{ color: 'var(--tv-text-secondary)' }}
          >
            <span>Coin</span>
            <span className="text-right">Vol 24h</span>
            <span className="text-right">MCap</span>
          </div>

          <div className="max-h-[290px] overflow-y-auto">
            {monitoringLoading && monitoringCoins.length === 0 ? (
              <div
                className="py-6 text-center text-[12px]"
                style={{ color: 'var(--tv-text-secondary)' }}
              >
                Đang tải danh sách Monitoring...
              </div>
            ) : filteredMonitoring.length === 0 ? (
              <div
                className="py-6 text-center text-[12px]"
                style={{ color: 'var(--tv-text-secondary)' }}
              >
                Không tìm thấy coin phù hợp.
              </div>
            ) : (
              filteredMonitoring.map((coin) => (
                <button
                  key={coin.symbol}
                  type="button"
                  className="grid w-full grid-cols-[1fr_76px_76px] items-center rounded px-1.5 py-1.5 text-left transition-colors hover:bg-[var(--tv-bg-hover)]"
                  onClick={() => {
                    setQueryInput(coin.baseAsset);
                    setInspectedSymbol(coin.symbol);
                    setTab('detail');
                    void loadCoin(coin.symbol);
                  }}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1">
                      <span
                        className="text-[12px] font-semibold"
                        style={{ color: 'var(--tv-text-bright)' }}
                      >
                        {coin.baseAsset}
                      </span>
                      <span className="h-1.5 w-1.5 rounded-full bg-[#F23645]" />
                    </div>
                    <div
                      className="truncate text-[10px]"
                      style={{ color: 'var(--tv-text-secondary)' }}
                    >
                      {coin.name}
                    </div>
                  </div>
                  <div
                    className="text-right text-[11px] tabular-nums"
                    style={{ color: 'var(--tv-text-primary)' }}
                  >
                    {formatCompactUsd(coin.spotVolume24h)}
                  </div>
                  <div
                    className="text-right text-[11px] tabular-nums"
                    style={{ color: 'var(--tv-text-secondary)' }}
                  >
                    {formatCompactUsd(coin.marketCap)}
                  </div>
                </button>
              ))
            )}
          </div>

          {monitoringUpdatedAt > 0 && (
            <div
              className="mt-2 border-t pt-1.5 text-center text-[10px]"
              style={{
                borderColor: 'var(--tv-border-subtle)',
                color: 'var(--tv-text-secondary)',
              }}
            >
              Cập nhật lúc {new Date(monitoringUpdatedAt).toLocaleTimeString('vi-VN')} · Nguồn: Binance Spot
            </div>
          )}
        </div>
      )}
    </div>
  );
};
