import { supabase } from "../lib/supabase";

function calculateExitPrice(entryPrice, direction, adminResult, payoutPercent) {
  const entry = Number(entryPrice);
  const pct = 0.0008; 

  if (adminResult === "win") {
    return +(entry * (direction === "long" ? 1 + pct : 1 - pct)).toFixed(2);
  }
  if (adminResult === "lose") {
    return +(entry * (direction === "long" ? 1 - pct : 1 + pct)).toFixed(2);
  }
  return +(entry * (1 + (Math.random() - 0.5) * 0.0002)).toFixed(2);
}

export async function createTrade({
  userId, coin, direction, timeframe, amount, payoutPercent, entryPrice, balanceBefore, expiresAt,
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
      expires_at: expiresAt, // Still save it, but the timer won't rely on it
    })
    .select()
    .single();

  if (error) throw new Error(error.message);
  return data;
}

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

// 🚨 THE FIX: This no longer relies on the expires_at column.
export async function settleExpiredTrades() {
  // Fetch ALL open trades
  const { data: openTrades, error } = await supabase
    .from("trade_history")
    .select("*")
    .eq("status", "open");

  if (error) {
    console.error("Error fetching open trades:", error);
    return;
  }
  if (!openTrades || openTrades.length === 0) return;

  const now = new Date().getTime();

  for (const trade of openTrades) {
    // Calculate when it should end based on created_at + timeframe (e.g., '1m' = 60000ms)
    const mins = parseInt(trade.timeframe) || 1;
    const createdTime = new Date(trade.created_at).getTime();
    const expiryTime = createdTime + (mins * 60 * 1000);

    // If current time is past the expiry (plus a 2-second buffer), settle it!
    if (now > expiryTime + 2000) {
      const { data: profile } = await supabase
        .from("profiles")
        .select("mode, trade_mode")
        .eq("id", trade.user_id)
        .single();
        
      const userMode = profile?.mode || profile?.trade_mode || 'neutral';
      await settleTrade(trade.id, userMode);
    }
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
