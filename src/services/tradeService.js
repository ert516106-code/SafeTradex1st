import { supabase } from "../lib/supabase";

// Calculate a realistic exit price based on the entry, direction, and admin result
function calculateExitPrice(entryPrice, direction, adminResult, payoutPercent) {
  const entry = Number(entryPrice);
  const pct = 0.0008; // Tiny 0.08% movement for visual realism

  if (adminResult === "win") {
    if (direction === "long") {
      return +(entry * (1 + pct)).toFixed(2);
    } else {
      return +(entry * (1 - pct)).toFixed(2);
    }
  }

  if (adminResult === "lose") {
    if (direction === "long") {
      return +(entry * (1 - pct)).toFixed(2);
    } else {
      return +(entry * (1 + pct)).toFixed(2);
    }
  }

  // Neutral → almost no change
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
  // 1. Fetch the live admin setting directly from the database
  const { data: profile } = await supabase
    .from("profiles")
    .select("mode, trade_mode")
    .eq("id", userId)
    .single();

  const adminResult = profile?.mode || profile?.trade_mode || "neutral";

  // 2. Calculate the visual exit price
  const exitPrice = calculateExitPrice(entryPrice, direction, adminResult, payoutPercent);

  // 3. Calculate the ACTUAL profit based on the payout percentage, NOT the tiny price movement
  let profit = 0;
  let result = "neutral";

  if (adminResult === "win") {
    // E.g., $100 amount * 30% = $30 profit
    profit = (Number(amount) * Number(payoutPercent)) / 100;
    result = "win";
  } else if (adminResult === "lose") {
    // They lose their entire trade amount
    profit = -Number(amount);
    result = "lose";
  } else {
    // NEUTRAL: Give them a 50/50 chance to win or lose
    if (Math.random() > 0.5) {
      profit = (Number(amount) * Number(payoutPercent)) / 100;
      result = "win";
    } else {
      profit = -Number(amount);
      result = "lose";
    }
  }

  // 4. Ensure precision to 2 decimal places
  profit = +profit.toFixed(2);
  const balanceAfter = +(Number(balanceBefore) + profit).toFixed(2);

  // 5. Save to database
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
      result: result, // "win" or "lose"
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
