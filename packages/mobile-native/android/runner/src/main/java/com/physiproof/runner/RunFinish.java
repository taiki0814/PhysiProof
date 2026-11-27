package com.physiproof.runner;

import java.util.ArrayList;
import java.util.function.Consumer;

/** Main-thread finish replies share the first terminal result. */
final class RunFinish<T> {
    private final ArrayList<Consumer<T>> waiting = new ArrayList<>();
    private T result;

    void subscribe(Consumer<T> callback) {
        if (result == null) waiting.add(callback);
        else callback.accept(result);
    }

    void resolve(T terminalResult) {
        if (result != null) return;
        result = terminalResult;
        for (Consumer<T> callback : waiting) callback.accept(result);
        waiting.clear();
    }
}
