import React, { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  WithdrawHeader,
  GlowCard,
  PrimaryButton,
  FieldLabel,
  CoinSelector,
  useWithdraw,
  getCoin,
  getNetwork,
} from "../../pages/Withdraw";
import { useMarket } from "../../contexts/MarketContext";

// Rounds DOWN to 8 decimals so we never go above the real balance
const floor8 = (n) => Math.floor((Number(n) || 0) * 1e8) / 1e8;

// 8 decimals max, no trailing zeros, never uses scientific notation
const fmtCoin = (n) => {
  const s = (Number(n) || 0).toFixed(8);
  return s.replace(/\.?0+$/, "") || "0";
};

const fmtUsd = (n) =>
  (Number(n) || 0).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

export default function ExternalWithdraw() {
  const navigate = useNavigate();
  const { draft, updateDraft } = useWithdraw();
  const { coins } = useMarket();

  const [coin, setCoin] = useState(draft.coin);
  const [walletAddress, setWalletAddress] = useState(draft.walletAddress || "");
  const [amountInput, setAmountInput] = useState(draft.amount || "");
  const [mode, setMode] = useState(draft.amount ? "coin" : "usd"); // "usd" | "coin"
  const [useMax, setUseMax] = useState(false);
  const [focusField, setFocusField] = useState(null);

  const selectedCoin = getCoin(coin);
  const network = getNetwork(draft.networkId);

  // Live price of the selected coin (USDT falls back to $1)
  const price = useMemo(() => {
    const found = (coins || []).find(
      (c) => String(c.symbol).toUpperCase() === String(coin).toUpperCase()
    );
    const p = Number(found?.price);
    if (p > 0) return p;
    return coin === "USDT" ? 1 : 0;
  }, [coins, coin]);

  // If we have no price, we can only type in the coin itself
  const activeMode = price > 0 ? mode : "coin";
  const typed = parseFloat(amountInput) || 0;

  // Always work out the coin amount, because that's what gets withdrawn
  const coinAmount = useMemo(() => {
    if (useMax) return floor8(selectedCoin.balance);
    if (activeMode === "coin") return floor8(typed);
    return price > 0 ? floor8(typed / price) : 0;
  }, [useMax, activeMode, typed, price, selectedCoin.balance]);

  const usdAmount = coinAmount * price;

  // Fee and minimum are priced in USDT (~ $1), so convert them into the selected coin
  const feeCoin = useMemo(() => {
    if (!network || price <= 0) return 0;
    return network.fee / price;
  }, [network, price]);

  const minCoin = useMemo(() => {
    if (!network || price <= 0) return 0;
    return network.min / price;
  }, [network, price]);

  const receives = useMemo(() => {
    if (!network) return 0;
    const value = coinAmount - feeCoin;
    return value > 0 ? value : 0;
  }, [coinAmount, feeCoin, network]);

  const belowMin = !!network && coinAmount > 0 && price > 0 && coinAmount < minCoin;
  const overBalance = coinAmount > selectedCoin.balance;

  const isValid = useMemo(() => {
    return (
      !!network &&
      price > 0 &&
      walletAddress.trim().length >= 10 &&
      coinAmount > 0 &&
      coinAmount >= minCoin &&
      coinAmount > feeCoin &&
      coinAmount <= selectedCoin.balance
    );
  }, [network, price, walletAddress, coinAmount, minCoin, feeCoin, selectedCoin]);

  const handlePaste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) setWalletAddress(text.trim());
    } catch {
      // Clipboard access denied or unavailable — ignore silently.
    }
  };

  const handleCoinChange = (symbol) => {
    setCoin(symbol);
    setAmountInput("");
    setUseMax(false);
  };

  const handleAmountChange = (e) => {
    setAmountInput(e.target.value);
    setUseMax(false);
  };

  const handleMax = () => {
    setUseMax(true);
    if (activeMode === "usd") {
      setAmountInput((Math.floor(selectedCoin.balance * price * 100) / 100).toFixed(2));
    } else {
      setAmountInput(fmtCoin(selectedCoin.balance));
    }
  };

  const handleToggleMode = () => {
    if (price <= 0) return;
    if (activeMode === "usd") {
      setMode("coin");
      setAmountInput(coinAmount > 0 ? fmtCoin(coinAmount) : "");
    } else {
      setMode("usd");
      setAmountInput(coinAmount > 0 ? (Math.floor(coinAmount * price * 100) / 100).toFixed(2) : "");
    }
  };

  const handleContinue = () => {
    if (!isValid) return;
    // The saved amount is always in the coin (e.g. ETH), never USD
    updateDraft({
      type: "external",
      coin,
      walletAddress: walletAddress.trim(),
      amount: String(coinAmount),
    });
    navigate("/withdraw/review");
  };

  const fieldBorder = (field) =>
    `1px solid ${focusField === field ? "rgba(167,139,250,0.6)" : "rgba(255,255,255,0.1)"}`;

  return (
    <div style={{ maxWidth: 480, margin: "0 auto", display: "flex", flexDirection: "column", minHeight: "100%" }}>
      <WithdrawHeader title="External Withdraw" />

      <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 18, padding: "22px 18px 32px" }}>
        <GlowCard style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <div>
            <FieldLabel>Coin</FieldLabel>
            <CoinSelector value={coin} onChange={handleCoinChange} />
          </div>

          <div>
            <FieldLabel>Network</FieldLabel>
            <button
              type="button"
              onClick={() => navigate("/withdraw/external/network")}
              style={{
                width: "100%",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                borderRadius: 16,
                border: network ? "1px solid rgba(124,58,237,0.35)" : "1px solid rgba(255,255,255,0.1)",
                background: network ? "rgba(124,58,237,0.08)" : "rgba(255,255,255,0.04)",
                padding: "14px 16px",
                cursor: "pointer",
                textAlign: "left",
              }}
            >
              {network ? (
                <span>
                  <span style={{ display: "block", fontSize: 14.5, fontWeight: 700, color: "#fff" }}>
                    {network.label}
                  </span>
                  <span style={{ display: "block", fontSize: 12, color: "rgba(255,255,255,0.45)" }}>
                    {network.chain}
                  </span>
                </span>
              ) : (
                <span style={{ fontSize: 14, color: "rgba(255,255,255,0.4)" }}>Select Network</span>
              )}
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" style={{ color: "rgba(255,255,255,0.4)" }}>
                <path d="M9 6l6 6-6 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          </div>

          <div>
            <FieldLabel>Wallet Address</FieldLabel>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                borderRadius: 16,
                border: fieldBorder("wallet"),
                background: "rgba(255,255,255,0.04)",
                padding: "13px 14px",
                transition: "border-color 0.2s ease",
              }}
            >
              <input
                value={walletAddress}
                onChange={(e) => setWalletAddress(e.target.value)}
                onFocus={() => setFocusField("wallet")}
                onBlur={() => setFocusField(null)}
                placeholder="Enter or paste wallet address"
                style={{
                  width: "100%",
                  background: "transparent",
                  border: "none",
                  outline: "none",
                  color: "#fff",
                  fontSize: 13.5,
                }}
              />
              <button
                type="button"
                onClick={handlePaste}
                style={{
                  flexShrink: 0,
                  border: "none",
                  borderRadius: 999,
                  background: "rgba(124,58,237,0.18)",
                  color: "#C4B5FD",
                  fontSize: 11.5,
                  fontWeight: 700,
                  padding: "6px 12px",
                  cursor: "pointer",
                }}
              >
                Paste
              </button>
            </div>
          </div>

          <div>
            <FieldLabel
              right={
                <button
                  type="button"
                  onClick={handleMax}
                  style={{
                    background: "none",
                    border: "none",
                    color: "#A78BFA",
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: "pointer",
                    padding: 0,
                  }}
                >
                  Max
                </button>
              }
            >
              Amount
            </FieldLabel>

            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                borderRadius: 16,
                border:
                  overBalance || belowMin
                    ? "1px solid rgba(248,113,113,0.7)"
                    : fieldBorder("amount"),
                background: "rgba(255,255,255,0.04)",
                padding: "14px 16px",
                transition: "border-color 0.2s ease",
              }}
            >
              {activeMode === "usd" && (
                <span style={{ fontSize: 19, fontWeight: 700, color: "rgba(255,255,255,0.5)" }}>$</span>
              )}
              <input
                type="number"
                inputMode="decimal"
                value={amountInput}
                onChange={handleAmountChange}
                onFocus={() => setFocusField("amount")}
                onBlur={() => setFocusField(null)}
                placeholder="0.00"
                style={{
                  width: "100%",
                  background: "transparent",
                  border: "none",
                  outline: "none",
                  color: "#fff",
                  fontSize: 19,
                  fontWeight: 700,
                }}
              />
              <button
                type="button"
                onClick={handleToggleMode}
                disabled={price <= 0}
                title="Switch between USD and coin"
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  fontSize: 12,
                  fontWeight: 700,
                  color: "#A78BFA",
                  background: "rgba(124,58,237,0.15)",
                  border: "none",
                  borderRadius: 999,
                  padding: "6px 10px",
                  whiteSpace: "nowrap",
                  cursor: price > 0 ? "pointer" : "default",
                }}
              >
                {activeMode === "usd" ? "USD" : coin}
                {price > 0 && (
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none">
                    <path
                      d="M7 4v14m0 0l-3-3m3 3l3-3M17 20V6m0 0l-3 3m3-3l3 3"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                )}
              </button>
            </div>

            {/* The converted value, shown under the input */}
            {price > 0 && (
              <p style={{ margin: "8px 2px 0", fontSize: 13, color: "rgba(255,255,255,0.65)", fontWeight: 600 }}>
                ≈{" "}
                {activeMode === "usd"
                  ? `${fmtCoin(coinAmount)} ${coin}`
                  : `$${fmtUsd(usdAmount)}`}
              </p>
            )}

            <p style={{ margin: "6px 2px 0", fontSize: 12, color: "rgba(255,255,255,0.4)" }}>
              Available:{" "}
              <span style={{ color: "rgba(255,255,255,0.75)", fontWeight: 600 }}>
                {fmtCoin(selectedCoin.balance)} {coin}
              </span>
              {price > 0 && (
                <span style={{ color: "rgba(255,255,255,0.4)" }}>
                  {" "}(≈ ${fmtUsd(selectedCoin.balance * price)})
                </span>
              )}
            </p>

            {overBalance && (
              <p style={{ margin: "6px 2px 0", fontSize: 12, color: "#F87171" }}>
                Amount is more than your available balance.
              </p>
            )}
            {!overBalance && belowMin && (
              <p style={{ margin: "6px 2px 0", fontSize: 12, color: "#F87171" }}>
                Minimum withdrawal is {fmtCoin(minCoin)} {coin} (≈ ${fmtUsd(network.min)}).
              </p>
            )}
          </div>
        </GlowCard>

        <div
          style={{
            borderRadius: 18,
            border: "1px solid rgba(124,58,237,0.18)",
            background: "linear-gradient(180deg, rgba(37,99,235,0.06), rgba(11,15,36,0.85))",
            padding: "16px 18px",
            display: "flex",
            flexDirection: "column",
            gap: 12,
          }}
        >
          <Row
            label="Blockchain Fee"
            value={network ? `${network.fee} ${network.feeUnit}` : "—"}
            sub={network && price > 0 ? `≈ ${fmtCoin(feeCoin)} ${coin}` : null}
          />
          <Row
            label="Minimum Withdrawal"
            value={network ? `${network.min} ${network.feeUnit}` : "—"}
            sub={network && price > 0 ? `≈ ${fmtCoin(minCoin)} ${coin}` : null}
          />
          <div style={{ height: 1, background: "rgba(255,255,255,0.08)" }} />
          <Row
            label="Recipient Receives"
            value={network ? `${fmtCoin(receives)} ${coin}` : "—"}
            sub={network && price > 0 ? `≈ $${fmtUsd(receives * price)}` : null}
            highlight
          />
        </div>

        <div style={{ marginTop: "auto", paddingTop: 4 }}>
          <PrimaryButton onClick={handleContinue} disabled={!isValid}>
            Continue
          </PrimaryButton>
        </div>
      </div>
    </div>
  );
}

function Row({ label, value, sub = null, highlight = false }) {
  return (
    <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between" }}>
      <span style={{ fontSize: 12.5, color: "rgba(255,255,255,0.5)" }}>{label}</span>
      <span style={{ textAlign: "right" }}>
        <span
          style={{
            display: "block",
            fontSize: highlight ? 14.5 : 13,
            fontWeight: highlight ? 800 : 600,
            color: highlight ? "#A78BFA" : "rgba(255,255,255,0.85)",
          }}
        >
          {value}
        </span>
        {sub && (
          <span style={{ display: "block", marginTop: 2, fontSize: 11.5, color: "rgba(255,255,255,0.4)" }}>
            {sub}
          </span>
        )}
      </span>
    </div>
  );
}
