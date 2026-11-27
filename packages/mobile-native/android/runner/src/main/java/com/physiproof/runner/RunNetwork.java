package com.physiproof.runner;

/** A run can change transports while a validated default is available. A gap is terminal. */
final class RunNetwork<T> {
    private boolean interrupted;

    synchronized T observe(T validatedDefault) {
        if (validatedDefault == null) interrupted = true;
        return interrupted ? null : validatedDefault;
    }

    T capabilitiesChanged(T changed, boolean validated, T validatedDefault) {
        return observe(!validated && changed.equals(validatedDefault) ? null : validatedDefault);
    }

    T lost(T lost, T validatedDefault) {
        return observe(lost.equals(validatedDefault) ? null : validatedDefault);
    }
}
