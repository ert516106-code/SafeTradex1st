import { supabase } from "../lib/supabase";

// result must be "win" or "lose" (the final outcome of the trade)
function calculateExitPrice(entryPrice, direction, result) {
  const entry = Number(entryPrice);
  const pct = 0.0008;

  if (result === "win") {
    return +(entry * (direction === "long" ? 1 + pct : 1 - pct)).toFixed(2);
  }
  return +(entry * (direction === "long" ? 1 - pct : 1 + pct)).toFixed(2);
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
      expires_at: expiresAt,
    })
    .select()
    .single();

  if (error) throw new Error(error.message);
  return data;
}

export async function settleTrade(tradeId, adminResult = "neutral") {
  const { data: trade, error: tradeErr } = await supabase
    .from("trade_history")
    .select("*")
    .eq("id", tradeId)
    .single();

  if (tradeErr || !trade) throw new Error(tradeErr?.message || "Trade not found");

  // Already settled by someone else: just return that result
  if (trade.status === "closed") return trade;

  const amount = Number(trade.amount);
  const winProfit = +((amount * Number(trade.payout_percent)) / 100).toFixed(2);

  let result;
  if (adminResult === "win") result = "win";
  else if (adminResult === "lose") result = "lose";
  else result = Math.random() > 0.5 ? "win" : "lose";

  const profit = result === "win" ? winProfit : -amount;
  const exitPrice = calculateExitPrice(trade.entry_price, trade.direction, result);

  // Use the CURRENT balance so overlapping trades don't overwrite each other
  const { data: profile, error: profErr } = await supabase
    .from("profiles")
    .select("usdt")
    .eq("id", trade.user_id)
    .single();

  if (profErr || !profile) throw new Error(profErr?.message || "Profile not found");

  const balanceAfter = +(Number(profile.usdt || 0) + profit).toFixed(2);

  // Claim the trade first: only one caller can change open -> closed
  const { data: closed, error } = await supabase
    .from("trade_history")
    .update({
      status: "closed",
      outcome: result,
      result: result,
      profit: profit,
      exit_price: exitPrice,
      balance_after: balanceAfter,
      closed_at: new Date().toISOString(),
    })
    .eq("id", tradeId)
    .eq("status", "open")
    .select()
    .maybeSingle();

  if (error) throw new Error(error.message);

  if (!closed) {
    // Someone else settled it first, so return their result
    const { data: existing } = await supabase
      .from("trade_history")
      .select("*")
      .eq("id", tradeId)
      .single();
    return existing;
  }

  const { data: updated, error: updErr } = await supabase
    .from("profiles")
    .update({ usdt: balanceAfter })
    .eq("id", trade.user_id)
    .select();

  if (updErr) throw new Error(updErr.message);
  if (!updated || updated.length === 0) {
    throw new Error("Balance update blocked (check Supabase RLS policy on profiles)");
  }

  return closed;
}

// Settles any open trades whose time is up (does not rely on expires_at)
export async function settleExpiredTrades() {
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
    const mins = parseInt(trade.timeframe) || 1;
    const createdTime = new Date(trade.created_at).getTime();
    const expiryTime = createdTime + mins * 60 * 1000;

    // Past expiry (plus a 2-second buffer): settle it
    if (now > expiryTime + 2000) {
      const { data: profile } = await supabase
        .from("profiles")
        .select("mode, trade_mode")
        .eq("id", trade.user_id)
        .single();

      const userMode = profile?.mode || profile?.trade_mode || "neutral";

      try {
        await settleTrade(trade.id, userMode);
      } catch (err) {
        console.error("Failed to settle trade", trade.id, err);
      }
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
