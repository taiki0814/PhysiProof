package com.physiproof.runner;

import org.junit.Test;
import static org.junit.Assert.*;

public class RunLocationTest {
    private static final long NOW=100_000_000_000L;
    @Test public void onlyFreshRealAccurateFixesAreUsable(){
        assertTrue(RunLocation.usable(false,true,30,35,139,NOW-15_000_000_000L,NOW));
        assertFalse(RunLocation.usable(true,true,5,35,139,NOW,NOW));
        assertFalse(RunLocation.usable(false,false,0,35,139,NOW,NOW));
        assertFalse(RunLocation.usable(false,true,31,35,139,NOW,NOW));
        assertFalse(RunLocation.usable(false,true,5,35,139,NOW-15_000_000_001L,NOW));
        assertFalse(RunLocation.usable(false,true,5,35,139,NOW+1,NOW));
    }
    @Test public void invalidNumericFixesCannotBecomeRouteDistance(){
        assertFalse(RunLocation.usable(false,true,Float.NaN,35,139,NOW,NOW));
        assertFalse(RunLocation.usable(false,true,-1,35,139,NOW,NOW));
        assertFalse(RunLocation.usable(false,true,5,Double.NaN,139,NOW,NOW));
        assertFalse(RunLocation.usable(false,true,5,91,139,NOW,NOW));
        assertFalse(RunLocation.usable(false,true,5,35,181,NOW,NOW));
        assertFalse(RunLocation.usable(false,true,5,35,139,0,NOW));
    }
}
