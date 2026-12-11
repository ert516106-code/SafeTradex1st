import { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { X, TrendingUp, TrendingDown } from 'lucide-react';
import { useMarket } from '../../contexts/MarketContext';
import TradingHeader from './TradingHeader';
import TradingChart from './TradingChart';
import { supabase } from "../../lib/supabase";
import * as tradeService from "../../services/tradeService";
import { addActiveOrder, removeActiveOrder } from '../../lib/orderStore';

const periods = [
  { label: '1m', seconds: 60, profit: '+30.00%', rate: 0.30, minAmount: 100 },
  { label: '2m', seconds: 120, profit: '+45.00%', rate: 0.45, minAmount: 2000 },
  { label: '3m', seconds: 180, profit: '+75.00%', rate: 0.75, minAmount: 10000 },
  { label: '5m', seconds: 300, profit: '+100.00%', rate: 1.00, minAmount: 20000 },
];

const quickAmounts = [100, 500, 1000, 5000, 10000, 50000];

function formatMM(secs) {
  const m = String(Math.floor(secs / 60)).padStart(2, '0');
  const s = String(secs % 60).padStart(2, '0');
  return `${m}:${s}`;
}

const CircleTimer = ({ total, remaining }) => {
  const r = 54;
  const circ = 2 * Math.PI * r;
  const progress = total > 0 ? remaining / total : 0;
  const offset = circ * (1 - progress);

  return (
    <div style={{ position: 'relative', width: 140, height: 140 }}>
      <svg width="140" height="140" style={{ transform: 'rotate(-90deg)' }}>
        <circle cx="70" cy="70" r={r} fill="none" stroke="#1e293b" strokeWidth="8" />
        <circle cx="70" cy="70" r={r} fill="none" stroke="#10b981" strokeWidth="8"
          strokeDasharray={circ} strokeDashoffset={offset} strokeLinecap="round"
          style={{ transition: 'stroke-dashoffset 1s linear' }} />
      </svg>
      <div style={{
        position: 'absolute', top: 2, left: '50%', transform: 'translateX(-50%)',
        width: 12, height: 12, borderRadius: '50%', backgroundColor: '#10b981',
        border: '2px solid #0d1322', boxShadow: '0 0 0 2px #10b981',
      }} />
      <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <span style={{ fontSize: 28, fontWeight: 800, color: '#f8fafc', letterSpacing: 1 }}>
          {formatMM(remaining)}
        </span>
      </div>
    </div>
  );
};

const InfoRow = ({ label, value, valueColor, bold }) => (
  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
    <span style={{ color: '#94a3b8' }}>{label}</span>
    <span style={{ fontWeight: bold ? 700 : 500, color: valueColor || '#f8fafc' }}>{value}</span>
  </div>
);

export default function TradingModal({
  open, onClose, type = 'long', coin: coinProp = 'BTC', coinId,
  balance = 0, balanceUSDT = 0, balanceCoin = 0,
  currentPrice: currentPriceProp = 0,
  onTradeComplete, onOrderComplete, onBalanceChange,
}) {
  const { coins } = useMarket();

  const coinObj = useMemo(() => {
    if (coins && coins.length > 0) return coins.find((c) => c.id === coinId) || coins[0] || null;
    return null;
  }, [coins, coinId]);

  const coin = typeof coinProp === 'string' ? coinProp : coinObj?.symbol || 'BTC';
  const currentPrice = currentPriceProp || coinObj?.price || 0;

  const [period, setPeriod] = useState(periods[0]);
  const [amount, setAmount] = useState('');
  const [phase, setPhase] = useState('idle');
  const [countdown, setCountdown] = useState(0);
  const [result, setResult] = useState(null);
  const [livePrice, setLivePrice] = useState(currentPrice);
  const [entryPrice, setEntryPrice] = useState(currentPrice);

  const entryPriceRef = useRef(currentPrice
