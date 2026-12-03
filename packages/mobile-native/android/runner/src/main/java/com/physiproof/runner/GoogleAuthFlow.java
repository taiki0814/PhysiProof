package com.physiproof.runner;

import java.util.function.BooleanSupplier;

/** Main-thread, memory-only Google requests, bound to the current trusted page generation. */
final class GoogleAuthFlow {
    static final String CLIENT_ID = "610074930398-pni2jpj7els7qnf5c7n560cmre9o25tp.apps.googleusercontent.com";
    static final int MAX_MESSAGE_LENGTH = 8192;
    static final int MAX_CREDENTIAL_LENGTH = 8000;
    static final String ERROR = "Googleログインの操作を完了できませんでした。再試行してください。";
    static final String CANCELLED = "Googleログインを中止しました。";

    interface Reply {
        // A null credential is only used for successful credential-state clearing.
        void success(String credential);
        void error(String message);
    }

    interface Completion {
        boolean isActive();
        void onCancel(Runnable cancellation);
        void success(String credential);
        void failure(boolean cancelled);
        default void failure(String code) { failure(false); }
    }

    interface Provider {
        void signIn(String nonce, Completion completion);
        void signOut(Completion completion);
    }

    private final Provider provider;
    private final BooleanSupplier trustedPage;
    private Pending pending;
    private long generation;
    private boolean closed;

    GoogleAuthFlow(Provider provider, BooleanSupplier trustedPage) {
        this.provider = provider;
        this.trustedPage = trustedPage;
    }

    static boolean validId(Object id) {
        return id instanceof String && ((String) id).matches("[A-Za-z0-9_.:-]{1,128}");
    }

    static boolean validInput(Object clientId, Object nonce) {
        return CLIENT_ID.equals(clientId) && nonce instanceof String
            && ((String) nonce).matches("[a-f0-9]{64}");
    }

    void signIn(String id, Object clientId, Object nonce, Reply reply) {
        if (!validId(id) || !validInput(clientId, nonce) || closed || !trustedPage.getAsBoolean()) {
            reply.error(ERROR);
            return;
        }
        // A clear operation must finish before any new credential selection starts.
        if (pending != null && !pending.signIn) { reply.error(ERROR); return; }
        abort(true);
        Pending request = new Pending(id, true, reply);
        pending = request;
        try { provider.signIn((String) nonce, request); }
        catch (Exception ignored) { request.failure(false); }
    }

    void signOut(String id, Reply reply) {
        if (!validId(id) || closed || !trustedPage.getAsBoolean() || (pending != null && !pending.signIn)) {
            reply.error(ERROR);
            return;
        }
        abort(true);
        Pending request = new Pending(id, false, reply);
        pending = request;
        try { provider.signOut(request); }
        catch (Exception ignored) { request.failure(false); }
    }

    boolean cancel(Object requestId) {
        if (!validId(requestId) || pending == null || !pending.signIn || !pending.id.equals(requestId)) return false;
        abort(true);
        return true;
    }

    void pageChanged() {
        generation++;
        abort(false);
    }

    void close() {
        closed = true;
        pageChanged();
    }

    private void abort(boolean notify) {
        Pending previous = pending;
        pending = null; // Invalidate before cancellation can synchronously invoke a callback.
        if (previous == null) return;
        previous.cancelProvider();
        if (notify && !closed && trustedPage.getAsBoolean()) previous.reply.error(CANCELLED);
    }

    private final class Pending implements Completion {
        final String id;
        final boolean signIn;
        final Reply reply;
        final long pageGeneration = generation;
        Runnable cancellation;

        Pending(String id, boolean signIn, Reply reply) {
            this.id = id;
            this.signIn = signIn;
            this.reply = reply;
        }

        @Override public boolean isActive() {
            return !closed && pending == this && pageGeneration == generation && trustedPage.getAsBoolean();
        }

        @Override public void onCancel(Runnable cancellation) {
            this.cancellation = cancellation;
            if (!isActive()) cancelProvider();
        }

        void cancelProvider() {
            Runnable cancel = cancellation;
            cancellation = null;
            try { if (cancel != null) cancel.run(); }
            catch (Exception ignored) { /* No provider messages, requests or credentials in logs. */ }
        }

        @Override public void success(String credential) {
            if (!isActive()) return;
            if (signIn && (credential == null || credential.isEmpty() || credential.length() > MAX_CREDENTIAL_LENGTH)) {
                failure(false);
                return;
            }
            pending = null;
            cancellation = null;
            reply.success(signIn ? credential : null);
        }

        @Override public void failure(boolean cancelled) {
            if (!isActive()) return;
            pending = null;
            cancellation = null;
            reply.error(cancelled ? CANCELLED : ERROR);
        }

        @Override public void failure(String code) {
            if (!isActive()) return;
            pending = null;
            cancellation = null;
            // Only fixed public categories may cross the WebView boundary.
            reply.error(code != null && code.matches("google_(no_credential|provider|unsupported|interrupted|configuration|credential|unknown)") ? code : ERROR);
        }
    }
}
