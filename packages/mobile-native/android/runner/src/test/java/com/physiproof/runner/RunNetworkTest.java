package com.physiproof.runner;

import org.junit.Test;
import static org.junit.Assert.*;

public class RunNetworkTest {
    @Test public void seamlessHandoverUsesValidatedReplacementForNextRequest() {
        RunNetwork<String> run = new RunNetwork<>();
        assertEquals("wifi", run.observe("wifi"));
        assertEquals("cell", run.observe("cell"));
        assertEquals("cell", run.capabilitiesChanged("wifi", false, "cell"));
        assertEquals("cell", run.lost("wifi", "cell"));
        assertEquals("cell", run.observe("cell"));
    }

    @Test public void losingDefaultBetweenTicksCannotReplayAfterFastReconnect() {
        RunNetwork<String> run = new RunNetwork<>();
        assertEquals("wifi", run.observe("wifi"));
        assertNull(run.lost("wifi", null));
        assertNull(run.observe("cell"));
        assertNull(run.observe("wifi"));
        assertEquals("cell", new RunNetwork<String>().observe("cell"));
    }

    @Test public void validationLossOnCurrentDefaultRemainsTerminalAfterValidationReturns() {
        RunNetwork<String> run = new RunNetwork<>();
        assertEquals("wifi", run.observe("wifi"));
        // The callback can still report a real loss after the current snapshot has recovered.
        assertNull(run.capabilitiesChanged("wifi", false, "wifi"));
        assertNull(run.capabilitiesChanged("wifi", true, "wifi"));
        assertNull(run.observe("cell"));
    }

    @Test public void unvalidatedReplacementCannotCarryHeartbeatOrFinalRequest() {
        RunNetwork<String> run = new RunNetwork<>();
        assertEquals("wifi", run.observe("wifi"));
        assertNull(run.capabilitiesChanged("cell", false, null));
        assertNull(run.observe("cell"));
    }

    @Test public void lossOfCurrentDefaultOverridesAStaleValidatedSnapshot() {
        RunNetwork<String> run = new RunNetwork<>();
        assertEquals("wifi", run.observe("wifi"));
        assertNull(run.lost("wifi", "wifi"));
        assertNull(run.observe("wifi"));
    }

    @Test public void requestTimeGapAlsoPreventsReplay() {
        RunNetwork<String> run = new RunNetwork<>();
        assertEquals("wifi", run.observe("wifi"));
        assertNull(run.observe(null));
        assertNull(run.observe("cell"));
    }
}
