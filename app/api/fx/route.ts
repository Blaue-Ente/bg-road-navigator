import { NextResponse } from "next/server";
import { fetchEuroRates, fetchRegionalRates } from "@/lib/api-clients/frankfurter";

export async function GET() {
  const [quote, regional] = await Promise.all([fetchEuroRates(), fetchRegionalRates()]);
  if (!quote) {
    return NextResponse.json(
      { error: "FX unavailable", code: "FX_UNAVAILABLE" },
      { status: 503 }
    );
  }
  return NextResponse.json({
    ...quote,
    rates: { ...quote.rates, ...regional.rates },
    dates: regional.dates,
  });
}
