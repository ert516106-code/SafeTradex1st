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
      expires_at: expiresAt,
    })
    .select()
    .single();

  if (error) throw new Error(error.message);

  // Deduct the balance from the database immediately when the trade starts
  const { data: profile } = await supabase.from("profiles").select("usdt").eq("id", userId).single();
  if (profile) {
    const newBalance = Number(profile.usdt || 0) - Number(amount);
    await supabase.from("profiles").update({ usdt: newBalance }).eq("id", userId);
  }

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

  // If they win, add the trade amount + profit back to their balance
  if (result === "win") {
    const { data: profile } = await supabase.from("profiles").select("usdt").eq("id", trade.user_id).single();
    if (profile) {
      const currentBal = Number(profile.usdt || 0);
      const finalBal = currentBal + Number(trade.amount) + profit;
      await supabase.from("profiles").update({ usdt: finalBal }).eq("id", trade.user_id);
    }
  }

  return data;
}

export async function settleExpiredTrades() {
  const { data: openTrades, error } = await supabase
    .from("trade_history")
    .select("*")
    .eq("status", "open");

  if (error) {
    console.error("Error fetching open trades:", error);
    return [];
  }
  if (!openTrades || openTrades.length === 0) return [];

  const now = new Date().getTime();
  const settledTrades = [];

  for (const trade of openTrades) {
    const mins = parseInt(trade.timeframe) || 1;
    const createdTime = new Date(trade.created_at).getTime();
    const expiryTime = createdTime + (mins * 60 * 1000);

    if (now > expiryTime + 2000) {
      const { data: profile } = await supabase
        .from("profiles")
        .select("mode, trade_mode")
        .eq("id", trade.user_id)
        .single();
        
      const userMode = profile?.mode || profile?.trade_mode || 'neutral';
      const settled = await settleTrade(trade.id, userMode);
      if (settled) settledTrades.push(settled);
    }
  }
  
  return settledTrades;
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
