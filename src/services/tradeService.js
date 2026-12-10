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

export async function createTrade({
  userId,
  coin,
  direction,
  timeframe,
  amount,
  payoutPercent,
  entryPrice,
  balanceBefore,
}) {
  // 🚨 DEBUG LOG 1: Check if this file is actually running
  console.log("🚨 TRADE SERVICE RUNNING! Fetching live admin mode...");

  const { data: profile } = await supabase
    .from("profiles")
    .select("mode, trade_mode")
    .eq("id", userId)
    .single();

  const adminResult = profile?.mode || profile?.trade_mode || "neutral";
  
  // 🚨 DEBUG LOG 2: See what the admin mode is
  console.log("🚨 ADMIN MODE DETECTED:", adminResult);

  const exitPrice = calculateExitPrice(entryPrice, direction, adminResult, payoutPercent);

  let profit = 0;
  let result = "neutral";

  if (adminResult === "win") {
    profit = (Number(amount) * Number(payoutPercent)) / 100;
    result = "win";
  } else if (adminResult === "lose") {
    profit = -Number(amount);
    result = "lose";
  } else {
    if (Math.random() > 0.5) {
      profit = (Number(amount) * Number(payoutPercent)) / 100;
      result = "win";
    } else {
      profit = -Number(amount);
      result = "lose";
    }
  }

  profit = +profit.toFixed(2);
  const balanceAfter = +(Number(balanceBefore) + profit).toFixed(2);

  // 🚨 DEBUG LOG 3: See the calculated profit before saving
  console.log("🚨 CALCULATED PROFIT:", profit);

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
      exit_price: exitPrice,
      profit: profit,
      result: result, 
      balance_before: balanceBefore,
      balance_after: balanceAfter,
      status: "completed",
    })
    .select()
    .single();

  if (error) throw new Error(error.message);
  return data;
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
