package com.physiproof.runner;

/** Only fresh, accurate real fixes can contribute a route segment. */
final class RunLocation {
    static final long MAX_AGE_NANOS = 15_000_000_000L;

    static boolean usable(boolean mocked, boolean hasAccuracy, float accuracy,
            double latitude, double longitude, long capturedNanos, long nowNanos) {
        long age = nowNanos - capturedNanos;
        return !mocked && hasAccuracy && Float.isFinite(accuracy) && accuracy >= 0 && accuracy <= 30
            && Double.isFinite(latitude) && Math.abs(latitude) <= 90
            && Double.isFinite(longitude) && Math.abs(longitude) <= 180
            && capturedNanos > 0 && age >= 0 && age <= MAX_AGE_NANOS;
    }
}
