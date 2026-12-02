package com.physiproof.runner;

import java.util.Locale;

final class RunNotification {
    static String progress(long elapsedMillis, double metres, Long measuredSteps) {
        long seconds = Math.max(0, elapsedMillis / 1000);
        return String.format(Locale.ROOT, "%02d:%02d:%02d · %.2f km · %s",
            seconds / 3600, seconds / 60 % 60, seconds % 60,
            Math.max(0, metres) / 1000, measuredSteps==null?"歩数未計測":Math.max(0,measuredSteps)+"歩（実測）");
    }
}
