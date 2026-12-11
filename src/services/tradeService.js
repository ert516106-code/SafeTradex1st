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
