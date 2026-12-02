package com.physiproof.runner;

import org.junit.Test;
import static org.junit.Assert.*;

public class RunNotificationTest {
    @Test public void notificationShowsElapsedDistanceAndSensorSteps(){
        assertEquals("01:02:03 · 1.23 km · 987歩（実測）",RunNotification.progress(3_723_000,1234,987L));
        assertEquals("00:00:00 · 0.00 km · 0歩（実測）",RunNotification.progress(-1,-1,-1L));
    }
    @Test public void distanceDoesNotInventSteps(){
        assertEquals("00:00:20 · 5.00 km · 0歩（実測）",RunNotification.progress(20000,5000,0L));
        assertEquals("00:00:20 · 5.00 km · 歩数未計測",RunNotification.progress(20000,5000,null));
    }
}
