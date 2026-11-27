package com.physiproof.runner;

/** Minimum Chromium runtime for the current hosted UI and origin-scoped bridges. */
final class WebRuntime {
    static boolean supports(String version, boolean messageListener) {
        if (!messageListener || version == null) return false;
        try { return Integer.parseInt(version.split("\\.", 2)[0]) >= 107; }
        catch (NumberFormatException error) { return false; }
    }
}
