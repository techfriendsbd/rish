export function journeyId() {
  try {
    const key = "rish_journey";
    const previous = sessionStorage.getItem(key);
    if (previous) return previous;
    const id = crypto.randomUUID(); sessionStorage.setItem(key, id); return id;
  } catch { return null; }
}
export function traceJourney(stage: "search" | "product" | "cart") {
  const id = journeyId();
  if (!id) return;
  void fetch("/api/metrics/journey", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ journeyId: id, stage }), keepalive: true }).catch(() => {});
}
