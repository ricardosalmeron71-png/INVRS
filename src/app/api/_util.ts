export function json(data: unknown, maxAge = 0) {
  return Response.json(data, {
    headers: { "Cache-Control": maxAge ? `public, s-maxage=${maxAge}, stale-while-revalidate=${maxAge * 2}` : "no-store" },
  });
}

export function fail(e: unknown, status = 502) {
  const message = e instanceof Error ? e.message : "Error al consultar datos";
  return Response.json({ error: message }, { status });
}

export function symbolsParam(req: Request, name = "symbols") {
  const v = new URL(req.url).searchParams.get(name) ?? "";
  return v
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s && s.length <= 30);
}
