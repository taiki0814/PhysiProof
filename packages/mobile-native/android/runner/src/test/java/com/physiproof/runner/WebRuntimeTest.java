package com.physiproof.runner;

import org.junit.Test;
import static org.junit.Assert.*;

public class WebRuntimeTest {
    @Test public void requiresModernProviderAndOriginScopedMessaging() {
        assertFalse(WebRuntime.supports("69.0.3497.100", false));
        assertFalse(WebRuntime.supports("106.0", true));
        assertTrue(WebRuntime.supports("107.0.0.1", true));
        assertTrue(WebRuntime.supports("138.0.0.1", true));
        assertFalse(WebRuntime.supports("138.0", false));
    }
    @Test public void rejectsUnavailableOrUnparseableProviders() {
        assertFalse(WebRuntime.supports(null, true));
        assertFalse(WebRuntime.supports("", true));
        assertFalse(WebRuntime.supports("unknown", true));
    }
}
