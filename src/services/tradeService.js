import { supabase } from "../lib/supabase";

function calculateExitPrice(entryPrice, direction, adminResult, payoutPercent) {
  const entry = Number(entryPrice);
  const pct = 0.0008; // 0.08% movement for visual realism

  if (adminResult === "win") {
    return +(entry * (direction === "long" ? 1 + pct : 1 - pct)).toFixed(2);
  }
  if (adminResult === "lose") {
    return +(entry * (direction === "long" ? 1 - pct : 1 + pct)).toFixed(2);
  }
  return +(entry * (1 + (Math.random() - 0.5) * 0.0002)).toFixed(2);
}

// 1. Create the trade instantly when the user clicks Confirm
export async function createTrade({
  userId,
  coin,
  direction,
  timeframe,
  amount,
  payoutPercent,
  entryPrice,
  balanceBefore,
  expiresAt,
}) {
  const { data, error } = await supabase
    .from("trade_history")
    .insert({
      user_id: userId,
      coin,
      direction,
      timeframe,
      amount,
      payout_percent: payoutPercent,
      entry_price: Number(entryPrice),
      status: "open",
      balance_before: balanceBefore,
      expires_at: expiresAt,
    })
    .select()
    .single();

  if (error) throw new Error(error.message);
  return data;
}

// 2. Settle the trade when the timer hits 0
export async function settleTrade(tradeId, adminResult) {
  const { data: trade } = await supabase
    .from("trade_history")
    .select("*")
    .eq("id", tradeId)
    .single();

  if (!trade || trade.status === "closed") return null;

  let profit = 0;
  let result = "neutral";

  if (adminResult === "win") {
    profit = (Number(trade.amount) * Number(trade.payout_percent)) / 100;
    result = "win";
  } else if (adminResult === "lose") {
    profit = -Number(trade.amount);
    result = "lose";
  } else {
    if (Math.random() > 0.5) {
      profit = (Number(trade.amount) * Number(trade.payout_percent)) / 100;
      result = "win";
    } else {
      profit = -Number(trade.amount);
      result = "lose";
    }
  }

  profit = +profit.toFixed(2);
  const exitPrice = calculateExitPrice(trade.entry_price, trade.direction, adminResult, trade.payout_percent);
  const balanceAfter = +(Number(trade.balance_before) + profit).toFixed(2);

  const { data, error } = await supabase
    .from("trade_history")
    .update({
      status: "closed",
      outcome: result,
      profit: profit,
      result: result,
      exit_price: exitPrice,
      balance_after: balanceAfter,
      closed_at: new Date().toISOString(),
    })
    .eq("id", tradeId)
    .select()
    .single();

  if (error) throw new Error(error.message);

  await supabase
    .from("profiles")
    .update({ usdt: balanceAfter })
    .eq("id", trade.user_id);

  return data;
}

// 3. For the App.jsx background timer (if user leaves the page)
export async function settleExpiredTrades() {
  const { data: openTrades, error } = await supabase
    .from("trade_history")
    .select("*, profiles(mode, trade_mode)")
    .eq("status", "open")
    .lt("expires_at", new Date().toISOString());

  if (error) throw error;
  if (!openTrades || openTrades.length === 0) return;

  for (const trade of openTrades) {
    const userMode = trade.profiles?.mode || trade.profiles?.trade_mode || 'neutral';
    await settleTrade(trade.id, userMode);
  }
}

export async function getUserTrades(userId) {
  const { data, error } = await supabase
    .from("trade_history")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });

  if (error) throw new Error(error.message);
  return data || [];
}

export async function getRecentTrades(limit = 50) {
  const { data, error } = await supabase
    .from("trade_history")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) throw new Error(error.message);
  return data || [];
}
